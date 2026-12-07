import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import { CreateProject, UpdateProject, type ProjectView } from '@arp/contracts';
import { AdminOnly, CurrentUser, SessionUser } from '../auth/decorators';
import { ZodBody } from '../common/zod-body.pipe';
import { ProjectsService } from './projects.service';

/** GET /projects — mọi tài khoản đã đăng nhập (spec "API chính"). */
@Controller('projects')
class ProjectsController {
  constructor(private readonly svc: ProjectsService) {}

  @Get()
  list(): Promise<ProjectView[]> {
    return this.svc.list();
  }
}

/** Quản lý dự án — chỉ admin. */
@AdminOnly()
@Controller('admin/projects')
class AdminProjectsController {
  constructor(private readonly svc: ProjectsService) {}

  @Get()
  list(): Promise<ProjectView[]> {
    return this.svc.list();
  }

  @Post()
  create(@CurrentUser() u: SessionUser, @Body(new ZodBody(CreateProject)) body: CreateProject) {
    return this.svc.create(u.id, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() u: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBody(UpdateProject)) body: UpdateProject,
  ) {
    return this.svc.update(u.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remove(u.id, id);
  }
}

@Module({
  controllers: [ProjectsController, AdminProjectsController],
  providers: [ProjectsService],
  exports: [ProjectsService],
})
export class ProjectsModule {}
