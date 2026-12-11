import { createApiApp } from './app';
import { logEnvReportOnce } from './env';

logEnvReportOnce();
const app = createApiApp();

export default app;
