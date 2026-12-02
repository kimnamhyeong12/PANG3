export const MAX_WORKBOOK_BYTES = 5 * 1024 * 1024;
export const MAX_WORKBOOK_ROWS = 5000;
export const MAX_WORKBOOK_COLUMNS = 64;
export const workbookReadOptions = { sheetRows: MAX_WORKBOOK_ROWS + 2, dense: true, bookVBA: false, bookFiles: false };

export function validateWorkbookBytes(input) {
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input);
  if (!bytes.length || bytes.length > MAX_WORKBOOK_BYTES) throw Error('5MB 이하의 엑셀·CSV 파일을 선택해 주세요.');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 4 || ![0x04034b50, 0x06054b50].includes(view.getUint32(0, true))) return;
  let end = bytes.length - 22;
  const lower = Math.max(0, bytes.length - 65557);
  while (end >= lower && view.getUint32(end, true) !== 0x06054b50) end--;
  if (end < lower) throw Error('정상적인 XLSX 파일을 선택해 주세요.');
  const count = view.getUint16(end + 10, true);
  let cursor = view.getUint32(end + 16, true), total = 0;
  if (count > 1000) throw Error('엑셀 내부 파일이 너무 많습니다. 시트를 나누어 주세요.');
  for (let i = 0; i < count; i++) {
    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) throw Error('엑셀 파일 구조를 확인해 주세요.');
    total += view.getUint32(cursor + 24, true);
    if (total > 32 * 1024 * 1024) throw Error('압축 해제 크기가 너무 큽니다. 엑셀 파일을 나누어 주세요.');
    cursor += 46 + view.getUint16(cursor + 28, true) + view.getUint16(cursor + 30, true) + view.getUint16(cursor + 32, true);
  }
}
export function validateWorkbookSheet(sheet, XLSX) {
  const range = XLSX.utils.decode_range(sheet['!fullref'] || sheet['!ref'] || 'A1');
  if (range.e.r >= MAX_WORKBOOK_ROWS + 1 || range.e.c >= MAX_WORKBOOK_COLUMNS) throw Error('시트는 머리글 포함 5,001행·64열 이하로 나누어 주세요.');
}
