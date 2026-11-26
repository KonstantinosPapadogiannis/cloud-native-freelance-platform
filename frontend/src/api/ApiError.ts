/** A failed request, with a message that is already in Greek. */
export class ApiError extends Error {
  status: number | null;
  code: string | null;
  fields: Record<string, string> | null;

  constructor(
    message: string,
    status: number | null,
    code: string | null,
    fields: Record<string, string> | null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.fields = fields;
  }
}
