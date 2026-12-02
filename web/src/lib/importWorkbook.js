import { validateWorkbookBytes, validateWorkbookSheet, workbookReadOptions } from '../../../frontend/utils/workbookLimits.js';
export function readImportWorkbook(bytes, fileName, XLSX) {
  validateWorkbookBytes(bytes);
  let workbook;
  if (/\.csv$/i.test(fileName)) {
    let source;
    try { source = new TextDecoder('utf-8', { fatal: true }).decode(bytes); }
    catch { source = new TextDecoder('euc-kr', { fatal: true }).decode(bytes); }
    workbook = XLSX.read(source, { ...workbookReadOptions, type: 'string' });
  } else {
    workbook = XLSX.read(bytes, { ...workbookReadOptions, type: 'array' });
  }
  if (workbook.SheetNames.length > 20) throw Error('시트는 파일당 20개 이하로 나누어 주세요.');
  workbook.SheetNames.forEach(name => validateWorkbookSheet(workbook.Sheets[name], XLSX));
  return workbook;
}
