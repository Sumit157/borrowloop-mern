// Normalises axios errors into UI-ready messages and per-field errors
// using the server contract: { message } or { message, errors: [{path,message}] }.
export function apiError(err, fallback = 'Something went wrong. Please try again.') {
  const data = err?.response?.data;
  return {
    message: data?.message || fallback,
    fieldErrors: data?.errors
      ? Object.fromEntries(data.errors.map((issue) => [issue.path, issue.message]))
      : {},
    status: err?.response?.status,
  };
}
