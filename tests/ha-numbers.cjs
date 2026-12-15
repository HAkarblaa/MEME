// Spoken Iraqi numbers become digits, and a voice or typed request fills the product draft locally.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const context=vm.createContext({});
vm.runInContext(fs.readFileSync('ha-tools.js','utf8')+';this.api={haNumbersToDigits,haLocalDraft}',context);
const {haNumbersToDigits:digits,haLocalDraft:draft}=context.api;
for(const [spoken,expected] of [
  ['ثلاث تالاف وخمسمية','3500'],['خمس آلاف','5000'],['ألف ونص','1500'],['الفين ونص','2500'],
  ['عشرين ألف','20000'],['خمسة وعشرين ألف','25000'],['مية وخمسين','150'],['اثنعش','12'],
  ['١٢٬٥٠٠ دينار','12500 دينار'],['5 الاف','5000'],['5,000','5000'],['ألف','1000'],
  ['روج، الكلفة ثلاث تالاف، البيع ثمن تالاف','روج، الكلفة 3000، البيع 8000'],
  ['الكمية 12 قطعة','الكمية 12 قطعة'],['و ما عندي','و ما عندي']
])assert.equal(digits(spoken),expected,spoken);
assert.deepEqual({...draft('ضيف منتج روج مطفي، كلفة الشراء ثلاث تالاف وخمسمية، سعر البيع ثمن تالاف، الكمية اثنعش')},
  {purchaseCost:3500,price:8000,stock:12,name:'روج مطفي'});
assert.deepEqual({...draft('غسول، كلفة الشراء 1500، سعر البيع 5000، الكمية 100')},{purchaseCost:1500,price:5000,stock:100,name:'غسول'});
assert.deepEqual({...draft('كريم اشتريته بألفين ونبيعه بخمس تالاف عندي عشر حبات')},{purchaseCost:2000,price:5000,stock:10,name:'كريم'});
console.log('PASS spoken Iraqi numbers and local product draft');
