// Validates one request source (body | query | params) with a Zod schema.
// On success the source is replaced by the parsed value, so unknown keys are
// stripped and coerced values (e.g. page numbers) reach the controller.
export default function validate(schema, source = 'body') {
  return (req, res, next) => {
    const result = schema.safeParse(req[source]);

    if (!result.success) {
      return res.status(400).json({
        success: false,
        message: 'Validation failed',
        errors: result.error.issues.map((issue) => ({
          path: issue.path.join('.'),
          message: issue.message,
        })),
      });
    }

    if (source === 'query') {
      // Express 5 exposes req.query as a prototype getter; shadow it with an own property.
      Object.defineProperty(req, 'query', {
        value: result.data,
        writable: true,
        configurable: true,
        enumerable: true,
      });
    } else {
      req[source] = result.data;
    }

    return next();
  };
}
