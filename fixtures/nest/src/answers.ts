import { applyDecorators, HttpCode, SerializeOptions } from "@nestjs/common";
import { ApiResponse } from "@nestjs/swagger";
import type { z } from "zod";

/** The status and schema of the answer: for the serializer, which drops every other field, and for the OpenAPI document. */
export const Answers = (status: number, schema?: z.ZodType) =>
  applyDecorators(HttpCode(status), ...(schema ? [SerializeOptions({ schema }), ApiResponse({ status, standardSchema: schema })] : [ApiResponse({ status })]));
