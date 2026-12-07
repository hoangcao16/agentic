import { createHash } from 'node:crypto';
import type { SemanticReloadResult, SemanticStatus } from '@arp/contracts';
import { loadSemantic, SemanticValidationError, type SemanticFile } from '@arp/semantic-schema';

/**
 * Nạp semantic layer của từng dự án — spec mục "Semantic layer", quy trình bước 4–5. CHECKLIST mục 1.B.
 *
 * - Git là nguồn duy nhất: file `semantic/<slug>.yaml`. App chỉ đọc, không bao giờ sửa YAML.
 * - Mỗi lần nội dung đổi tạo một phiên bản mới (semantic_versions). yamlHash nằm trong khoá cache,
 *   nên đổi semantic thì cache SqlPlan cũ tự hết hiệu lực.
 * - Runtime chỉ đổi semantic khi có reload (lúc khởi động hoặc admin bấm). File đổi trên đĩa
 *   giữa chừng không làm câu trả lời đổi lặng lẽ.
 * - Embedding (pgvector) làm ở giai đoạn 2.
 */

export interface VersionRow {
  version: number;
  yamlHash: string;
  loadedAt: Date;
}

/** Phần DB, tách ra để test không cần Prisma. */
export interface SemanticRepo {
  projectSlug(projectId: string): Promise<string | null>;
  activeVersion(projectId: string): Promise<VersionRow | null>;
  /** Tạo phiên bản mới và đặt làm phiên bản đang dùng, trong một transaction. */
  createActiveVersion(projectId: string, yamlHash: string): Promise<VersionRow>;
  audit(actorId: string | null, action: string, projectId: string, payload: object): Promise<void>;
}

/** Đọc nội dung `semantic/<slug>.yaml`. Ném lỗi có `code: 'ENOENT'` khi không có file. */
export type SemanticFileReader = (slug: string) => Promise<string>;

export interface ActiveSemantic {
  projectId: string;
  version: number;
  yamlHash: string;
  semantic: SemanticFile;
}

export class SemanticLoadError extends Error {
  constructor(
    message: string,
    public readonly issues: string[] = [],
  ) {
    super(issues.length ? `${message}\n- ${issues.join('\n- ')}` : message);
    this.name = 'SemanticLoadError';
  }
}

/** Slug được kiểm tra lại ở đây vì nó thành tên file: chặn mọi kiểu đi ra ngoài thư mục semantic. */
const SAFE_SLUG = /^[a-z0-9][a-z0-9-]{1,62}$/;

export class SemanticStore {
  private readonly active = new Map<string, ActiveSemantic>();
  /** Gộp các lần nạp đồng thời của cùng một dự án thành một. */
  private readonly loading = new Map<string, Promise<ActiveSemantic>>();

  constructor(
    private readonly repo: SemanticRepo,
    private readonly readFile: SemanticFileReader,
  ) {}

  /** Semantic đang dùng của dự án. Chưa nạp thì tự nạp (như lúc khởi động). */
  async getActive(projectId: string): Promise<ActiveSemantic> {
    const cached = this.active.get(projectId);
    if (cached) return cached;
    const pending = this.loading.get(projectId);
    if (pending) return pending;
    const p = this.load(null, projectId)
      .then((r) => r.active)
      .finally(() => this.loading.delete(projectId));
    this.loading.set(projectId, p);
    return p;
  }

  /** Đọc lại file từ đĩa; tạo phiên bản mới nếu nội dung đổi. YAML sai thì giữ phiên bản cũ. */
  async reload(actorId: string | null, projectId: string): Promise<SemanticReloadResult> {
    const { active, changed } = await this.load(actorId, projectId);
    return { version: active.version, yamlHash: active.yamlHash, changed };
  }

  async status(projectId: string): Promise<SemanticStatus> {
    const slug = await this.slugOf(projectId);
    const current = await this.repo.activeVersion(projectId);
    let fileHash: string | null = null;
    try {
      fileHash = sha256(await this.readFile(slug));
    } catch {
      fileHash = null;
    }
    const loaded = this.active.get(projectId);
    return {
      projectSlug: slug,
      version: current?.version ?? null,
      yamlHash: current?.yamlHash ?? null,
      loadedAt: current?.loadedAt.toISOString() ?? null,
      fileHash,
      inSync: !!current && fileHash === current.yamlHash,
      metrics: loaded ? Object.keys(loaded.semantic.metrics).length : 0,
      tables: loaded ? Object.keys(loaded.semantic.tables).length : 0,
    };
  }

  private async load(
    actorId: string | null,
    projectId: string,
  ): Promise<{ active: ActiveSemantic; changed: boolean }> {
    const slug = await this.slugOf(projectId);

    let text: string;
    try {
      text = await this.readFile(slug);
    } catch (err) {
      if ((err as { code?: string }).code === 'ENOENT') {
        throw new SemanticLoadError(`Chưa có file semantic/${slug}.yaml cho dự án này`);
      }
      throw err;
    }

    let semantic: SemanticFile;
    try {
      semantic = loadSemantic(text).semantic;
    } catch (err) {
      if (err instanceof SemanticValidationError) {
        throw new SemanticLoadError(`semantic/${slug}.yaml không hợp lệ, vẫn dùng phiên bản cũ`, err.issues);
      }
      throw err;
    }
    if (semantic.project !== slug) {
      throw new SemanticLoadError(
        `semantic/${slug}.yaml khai báo project: ${semantic.project}, phải trùng slug dự án (${slug})`,
      );
    }

    const yamlHash = sha256(text);
    const current = await this.repo.activeVersion(projectId);
    const changed = current?.yamlHash !== yamlHash;
    const row = changed ? await this.repo.createActiveVersion(projectId, yamlHash) : current!;

    const active: ActiveSemantic = { projectId, version: row.version, yamlHash, semantic };
    this.active.set(projectId, active);

    if (changed) {
      await this.repo.audit(actorId, 'semantic.reload', projectId, {
        version: row.version,
        yamlHash,
        changed,
      });
    }
    return { active, changed };
  }

  private async slugOf(projectId: string): Promise<string> {
    const slug = await this.repo.projectSlug(projectId);
    if (!slug) throw new SemanticLoadError('Không tìm thấy dự án');
    if (!SAFE_SLUG.test(slug)) throw new SemanticLoadError(`Slug dự án không hợp lệ: ${slug}`);
    return slug;
  }
}

/** Cùng cách băm với @arp/semantic-schema (sha256 của nội dung file). */
function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}
