// Customer page only: stands in for admin.js and operations.js, which only the
// admin page loads. Shared code lives in store-core.js.
let operations = {batches:[], entries:[], campaigns:[]};
let stopProductBarcodeScan;
const adminOnlyPage = () => '<h1>لوحة الإدارة</h1><a href="#home">الرئيسية</a>';
const managementPage = adminOnlyPage, expiryNotifications = adminOnlyPage, operationsPage = adminOnlyPage;
function startOperations() {}
function updateExpiryBell() {}
