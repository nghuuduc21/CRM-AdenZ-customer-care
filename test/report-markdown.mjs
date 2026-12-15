// Node test reporter: writes the "TCxx | scenario | expected" tests as a Markdown Pass/Fail table
// for the report (chapter 5.2). Used by `npm run test:bang`.
export default async function* markdown(source) {
  const rows = [];
  for await (const event of source) {
    if (event.type !== 'test:pass' && event.type !== 'test:fail') continue;
    const [id, scenario, expected] = String(event.data.name).split(' | ');
    if (!/^TC\d+/.test(id ?? '') || event.data.nesting !== 0) continue;
    rows.push({ id, scenario, expected, ok: event.type === 'test:pass' });
  }
  rows.sort((a, b) => a.id.localeCompare(b.id, 'en', { numeric: true }));
  const passed = rows.filter((r) => r.ok).length;
  const stamp = new Date().toLocaleString('vi-VN', { timeZone: 'Asia/Ho_Chi_Minh' });
  yield `# Kết quả kiểm thử chấm điểm quy tắc và phân khúc RFM\n\n`;
  yield `Chạy tự động lúc ${stamp} bằng \`npm run test:bang\` · ${passed}/${rows.length} ca đạt.\n\n`;
  yield `| Mã | Kịch bản | Kết quả kỳ vọng | Kết quả |\n| :-- | :-- | :-- | :-: |\n`;
  for (const r of rows) yield `| ${r.id} | ${r.scenario} | ${r.expected} | ${r.ok ? 'Đạt' : '**Không đạt**'} |\n`;
}
