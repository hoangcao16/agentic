import { Body, Controller, Delete, Get, HttpCode, Module, Param, ParseUUIDPipe, Patch, Post } from '@nestjs/common';
import {
  CreateDatasource,
  UpdateDatasource,
  type ConnectionTestResult,
  type DatasourceView,
} from '@arp/contracts';
import { AdminOnly, CurrentUser, SessionUser } from '../auth/decorators';
import { ZodBody } from '../common/zod-body.pipe';
import { DatasourcesService } from './datasources.service';
import { DATASOURCE_PROBE, MysqlProbe } from './mysql-probe';

/** CRUD /admin/datasources + POST /:id/test — spec "API chính". Chỉ admin. */
@AdminOnly()
@Controller('admin/datasources')
class AdminDatasourcesController {
  constructor(private readonly svc: DatasourcesService) {}

  @Get()
  list(): Promise<DatasourceView[]> {
    return this.svc.list();
  }

  @Post()
  create(@CurrentUser() u: SessionUser, @Body(new ZodBody(CreateDatasource)) body: CreateDatasource) {
    return this.svc.create(u.id, body);
  }

  @Patch(':id')
  update(
    @CurrentUser() u: SessionUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body(new ZodBody(UpdateDatasource)) body: UpdateDatasource,
  ) {
    return this.svc.update(u.id, id, body);
  }

  @Delete(':id')
  @HttpCode(204)
  remove(@CurrentUser() u: SessionUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.svc.remove(u.id, id);
  }

  @Post(':id/test')
  @HttpCode(200)
  test(@Param('id', ParseUUIDPipe) id: string): Promise<ConnectionTestResult> {
    return this.svc.test(id);
  }
}

@Module({
  controllers: [AdminDatasourcesController],
  providers: [DatasourcesService, { provide: DATASOURCE_PROBE, useClass: MysqlProbe }],
  exports: [DatasourcesService],
})
export class DatasourcesModule {}
