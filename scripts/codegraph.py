#!/usr/bin/env python3
"""Đồ thị import TypeScript của monorepo (thay cho codegraph, chỉ dùng thư viện chuẩn Python).

Dùng:
    python3 scripts/codegraph.py            # in báo cáo markdown
    python3 scripts/codegraph.py --json out.json   # thêm file đồ thị (nodes/edges)
    python3 scripts/codegraph.py --strict   # exit 1 nếu có vòng import hoặc vi phạm ranh giới

Báo cáo gồm: fan-in/fan-out, phụ thuộc giữa module, vòng import, file nguồn không ai import,
file nguồn chưa có test nào import, và kiểm tra ranh giới theo CLAUDE.md
(apps/web không import apps/api, không dùng thư viện LLM/DB).
"""
from __future__ import annotations

import argparse
import collections
import json
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {".git", "node_modules", ".next", "dist", ".turbo", "coverage"}
WORKSPACE_PKGS = {
    "@arp/contracts": "packages/contracts/src/index.ts",
    "@arp/semantic-schema": "packages/semantic-schema/src/index.ts",
}
WEB_FORBIDDEN = {"ai", "@ai-sdk", "mysql2", "@prisma", "pg", "ioredis"}
ENTRYPOINT = re.compile(r"(main\.ts|page\.tsx|layout\.tsx|cli\.ts|index\.ts|\.config\.ts)$")
IMPORT = re.compile(
    r"""(?:import|export)\s[^'"]*?from\s+['"]([^'"]+)['"]|import\(\s*['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]""",
    re.S | re.M,
)


def is_test(f: str) -> bool:
    return ".test." in f


def collect_files() -> list[str]:
    out = []
    for d, ds, fs in os.walk(ROOT):
        ds[:] = [x for x in ds if x not in SKIP_DIRS]
        for f in fs:
            if f.endswith((".ts", ".tsx")) and not f.endswith(".d.ts"):
                out.append(os.path.relpath(os.path.join(d, f), ROOT).replace(os.sep, "/"))
    return sorted(out)


ASSET = re.compile(r"\.(css|scss|svg|png|jpe?g|gif|webp|json)$")


def resolve(src: str, spec: str, fset: set[str]) -> str | None:
    if ASSET.search(spec):
        return "asset"
    if spec in WORKSPACE_PKGS:
        return WORKSPACE_PKGS[spec]
    base = None
    if spec.startswith("."):
        base = os.path.normpath(os.path.join(os.path.dirname(src), spec)).replace(os.sep, "/")
    elif spec.startswith("@/") and src.startswith("apps/web/"):
        base = "apps/web/src/" + spec[2:]
    if base is not None:
        base = re.sub(r"\.(js|mjs)$", "", base)
        for c in (base + ".ts", base + ".tsx", base + "/index.ts", base + "/index.tsx"):
            if c in fset:
                return c
        return None
    parts = spec.split("/")
    return "ext:" + ("/".join(parts[:2]) if spec.startswith("@") else parts[0])


def module_of(f: str) -> str:
    p = f.split("/")
    if p[:2] == ["apps", "api"]:
        if len(p) > 3 and p[2] == "src":
            return "api/" + (p[3] if len(p) > 4 else p[3].split(".")[0])
        return "api/" + p[2]
    if p[:2] == ["apps", "web"]:
        return "web/" + ("/".join(p[3:5]) if len(p) > 5 else p[3] if len(p) > 3 else p[2])
    return "/".join(p[:2])


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", help="ghi đồ thị ra file JSON")
    ap.add_argument("--strict", action="store_true", help="exit 1 khi có vòng import hoặc vi phạm ranh giới")
    args = ap.parse_args()

    files = collect_files()
    fset = set(files)
    edges: dict[str, set[str]] = collections.defaultdict(set)
    ext: dict[str, set[str]] = collections.defaultdict(set)
    loc: dict[str, int] = {}
    unresolved = []
    for f in files:
        text = open(os.path.join(ROOT, f), encoding="utf-8").read()
        loc[f] = text.count("\n")
        for m in IMPORT.finditer(text):
            spec = m.group(1) or m.group(2) or m.group(3)
            r = resolve(f, spec, fset)
            if r == "asset":
                continue
            if r is None:
                unresolved.append((f, spec))
            elif r.startswith("ext:"):
                ext[f].add(r[4:])
            else:
                edges[f].add(r)

    rev: dict[str, set[str]] = collections.defaultdict(set)
    for a, bs in edges.items():
        for b in bs:
            rev[b].add(a)
    fan_in = lambda f: len([x for x in rev[f] if not is_test(x)])  # noqa: E731

    # Vòng import (DFS)
    sys.setrecursionlimit(10000)
    color: dict[str, int] = {}
    stack: list[str] = []
    cycles: list[list[str]] = []

    def dfs(u: str) -> None:
        color[u] = 1
        stack.append(u)
        for v in sorted(edges[u]):
            if color.get(v) == 1:
                cycles.append(stack[stack.index(v):] + [v])
            elif not color.get(v):
                dfs(v)
        stack.pop()
        color[u] = 2

    for f in files:
        if not color.get(f):
            dfs(f)

    violations = []
    for f in files:
        if not f.startswith("apps/web/"):
            continue
        for b in edges[f]:
            if b.startswith("apps/api/"):
                violations.append(f"{f} import {b}")
        for p in ext[f]:
            if p in WEB_FORBIDDEN or p.split("/")[0] in WEB_FORBIDDEN:
                violations.append(f"{f} dùng thư viện {p}")

    mod_edges: collections.Counter = collections.Counter()
    for a, bs in edges.items():
        if is_test(a):
            continue
        for b in bs:
            if module_of(a) != module_of(b):
                mod_edges[(module_of(a), module_of(b))] += 1

    src = [f for f in files if not is_test(f)]
    orphans = [f for f in src if not rev[f] and not ENTRYPOINT.search(f)]
    test_only = [f for f in src if rev[f] and all(is_test(x) for x in rev[f])]
    untested = [f for f in src if not f.startswith("apps/web/") and not any(is_test(x) for x in rev[f])]

    w = print
    w("# Code graph\n")
    w(f"- File: {len(files)} ({len(files) - len(src)} test) · cạnh import nội bộ: {sum(map(len, edges.values()))}")
    w(f"- Dòng code TS: {sum(loc.values())}")
    w(f"- Vòng import: {len(cycles)} · vi phạm ranh giới web: {len(violations)} · import không giải được: {len(unresolved)}\n")

    w("## Fan-in cao nhất (không tính test)\n")
    for f in sorted(src, key=lambda f: (-fan_in(f), f))[:15]:
        if fan_in(f):
            w(f"- {fan_in(f)} · `{f}`")
    w("\n## Phụ thuộc giữa module (không tính test)\n")
    for (a, b), n in sorted(mod_edges.items()):
        w(f"- {a} → {b} ({n})")
    w("\n## Vòng import\n")
    w("\n".join("- " + " → ".join(c) for c in cycles) or "Không có.")
    w("\n## Vi phạm ranh giới (CLAUDE.md: web chỉ hiển thị)\n")
    w("\n".join("- " + v for v in violations) or "Không có.")
    w("\n## Chỉ được test import (đã cài nhưng chưa nối vào code chạy thật)\n")
    w("\n".join(f"- `{f}`" for f in test_only) or "Không có.")
    w("\n## Không ai import (trừ entrypoint)\n")
    w("\n".join(f"- `{f}`" for f in orphans) or "Không có.")
    w("\n## File nguồn API/packages chưa có test nào import trực tiếp\n")
    for f in sorted(untested, key=lambda f: -loc[f]):
        w(f"- {loc[f]} dòng · `{f}`")
    if unresolved:
        w("\n## Import không giải được\n")
        for f, s in unresolved:
            w(f"- `{f}` → `{s}`")
    w("\n## Thư viện ngoài theo app/package\n")
    agg: dict[str, set[str]] = collections.defaultdict(set)
    for f, ps in ext.items():
        agg["/".join(f.split("/")[:2])] |= ps
    for k in sorted(agg):
        w(f"- {k}: {', '.join(sorted(agg[k]))}")

    if args.json:
        with open(args.json, "w", encoding="utf-8") as fh:
            json.dump(
                {
                    "nodes": [{"id": f, "loc": loc[f], "test": is_test(f), "module": module_of(f)} for f in files],
                    "edges": [[a, b] for a in sorted(edges) for b in sorted(edges[a])],
                },
                fh,
                ensure_ascii=False,
                indent=1,
            )

    return 1 if args.strict and (cycles or violations) else 0


if __name__ == "__main__":
    sys.exit(main())
