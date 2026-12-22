/** Port of the server under test. Override with E2E_PORT when 3100 is taken by something else. */
export const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
export const BASE_URL = `http://localhost:${E2E_PORT}`;
