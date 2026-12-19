import { PartialType } from '@nestjs/swagger';
import { CreateColumnDto } from './create-column.dto';

/** Rename a column or change the status its tasks count as */
export class UpdateColumnDto extends PartialType(CreateColumnDto) {}
