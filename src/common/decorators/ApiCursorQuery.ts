import { applyDecorators } from '@nestjs/common';
import { ApiQuery } from '@nestjs/swagger';

/** Documents the optional `cursor` query parameter of a cursor-paginated list */
export const ApiCursorQuery = () =>
  applyDecorators(
    ApiQuery({
      name: 'cursor',
      required: false,
      type: String,
      description:
        'meta.nextCursor from the previous page. Leave out for the first page. With a cursor, page is ignored and no total is counted.',
    }),
  );
