/**
 * 备份 ZIP 结构自测（不依赖浏览器 IndexedDB 中的真实照片）。
 * 运行：pnpm test:backup
 */
import { selfTestBackupZipRoundtrip } from '../src/utils/backup';

const result = selfTestBackupZipRoundtrip();
if (!result.ok) {
  console.error('FAIL:', result.message);
  process.exit(1);
}
console.log('PASS:', result.message);