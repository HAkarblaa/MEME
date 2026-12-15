let auditRows = [];
let productReports = [];

async function refreshAudit() {
  if (!previewAsManager) return;
  const [audit,reports] = await Promise.all([
    cloud.from('lamsa_audit').select('*').order('created_at',{ascending:false}).limit(100),
    cloud.from('lamsa_reports').select('*').order('created_at',{ascending:false}).limit(100)
  ]);
  auditRows = cloudResult(audit);
  productReports = cloudResult(reports);
}

function auditPage() {
  if (!previewAsManager) return '';
  const names = {catalog:'الكتالوج',accounting:'المحاسبة',settings:'الإعدادات',lamsa_accounts:'الحسابات',orders:'الطلبات',lamsa_reports:'البلاغات'};
  return '<h1>سجل الإدارة والبلاغات</h1><h2>البلاغات</h2>' +
    (productReports.length ? tabbedList('reports',[['open','بانتظار المراجعة'],['reviewed','تمت المراجعة']],productReports,
      report => report.reviewed ? 'reviewed' : 'open',report => '<article class="panel"><strong>' +
      escape(products.find(p => p.id === report.product_id)?.name || report.product_id) + '</strong><p>' + escape(report.reason) + '</p>' +
      (report.reviewed ? '<p>تمت المراجعة</p>' : '<button data-review-report="' + report.id + '">تمت المراجعة</button>') + '</article>') : '<p>ماكو بلاغات.</p>') +
    '<h2>السجل</h2>' + (auditRows.length ? tabbedList('audit',Object.entries(names).filter(([area]) => auditRows.some(row => row.area === area))
      .concat([...new Set(auditRows.map(row => row.area))].filter(area => !names[area]).map(area => [area,area])),auditRows,row => row.area,row => '<div class="panel"><strong>' + escape(names[row.area] || row.area) + '</strong> · ' +
      escape(names[row.target] || row.target) + ' · ' + escape(accountLabels[row.action] || ({updated:'تعديل',reviewed:'مراجعة'})[row.action] || orderStatuses[row.action] || row.action) +
      '<p>' + escape(row.actor || 'النظام') + ' · ' + escape(new Date(row.created_at).toLocaleString('en-GB',{timeZone:'Asia/Baghdad'})) + '</p></div>') : '<p>ماكو عمليات مسجّلة.</p>');
}

function productReportPage(id) {
  const product = products.find(p => p.id === id && productVisible(p));
  if (!product || accountReview?.status !== 'approved' || previewAsManager) return '<p>البلاغات متاحة للحساب الموافق عليه.</p>';
  return '<h1>بلاغ عن ' + escape(product.name) + '</h1><form class="panel" data-product-report="' + escape(id) +
    '"><label>السبب<textarea name="reason" minlength="3" maxlength="500" required></textarea></label><button>إرسال البلاغ</button></form>';
}
