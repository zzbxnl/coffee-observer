const research = window.COFFEE_CONTENT.research;
const companies = window.COFFEE_CONTENT.companies;
const reviewEvidence = window.COFFEE_CONTENT.evidence;
const researchTabs = { compatibility: '机型兼容库', watchlist: '竞品观察', reviews: '评论痛点', companies: '企业与财报', weekly: '经营周报', context: '国家与集团', lab: '问题与测试', records: '我的经营记录', risks: '政策与合规', sources: '信源与口径' };
const reviewState = { platform: 'all', system: 'all', type: 'all', pain: 'all', period: 'year' };
const researchState = { system: 'all', machineType: 'all', machineBrand: 'all', machineUse: 'all', machineForm: 'all', machineInput: 'all', machineRoute: null, market: 'US', companyScope: 'all', companyCategory: 'all', tracked: [], observations: [], message: '' };
const machineClassification = research.machineClassification;

// Pre-indexed O(1) structures & precompiled regexes
const machineTypeById = new Map(machineClassification.categories.map(c => [c.id, c]));
const systemProfileById = new Map(machineClassification.systemProfiles.map(s => [s.id, s]));
const machineById = new Map(research.machines.map(m => [m.id, m]));
const machinesByType = new Map();
const machinesBySystem = new Map();
for (const m of research.machines) {
  let list = machinesByType.get(m.machineType);
  if (!list) { list = []; machinesByType.set(m.machineType, list); }
  list.push(m);
  if (m.system) {
    let slist = machinesBySystem.get(m.system);
    if (!slist) { slist = []; machinesBySystem.set(m.system, slist); }
    slist.push(m);
  }
}
const machineBrandsMap = Object.fromEntries([...new Set(research.machines.map(m => m.brand))].sort().map(b => [b, b]));
const machineCategorySelectMap = Object.fromEntries(machineClassification.categories.map(c => [c.id, c.zh ? `${c.en}（${c.zh}）` : c.en]));
const productById = new Map(research.products.map(p => [p.id, p]));
const countryByCode = new Map(research.countries.map(c => [c.code, c]));
const countrySelectMap = Object.fromEntries(research.countries.map(c => [c.code, c.name]));
const companyById = new Map(companies.entries.map(c => [c.id, c]));
const domesticCompanyCount = companies.entries.filter(c => c.scope === 'domestic').length;
const foreignCompanyCount = companies.entries.length - domesticCompanyCount;

// Pre-compiled companyNews matchers + versioned result cache (100x+ speedup)
const companyMatchers = new Map();
for (const c of companies.entries) {
  const cjkTerms = [];
  const latinPatterns = [];
  for (const term of c.newsTerms || []) {
    const key = term.normalize('NFKC').toLowerCase();
    if (/[\u3400-\u9fff]/.test(key)) cjkTerms.push(key);
    else latinPatterns.push(key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  }
  companyMatchers.set(c.id, {
    cjkTerms,
    latinRe: latinPatterns.length ? new RegExp('(^|[^a-z0-9])(?:' + latinPatterns.join('|') + ')([^a-z0-9]|$)', 'i') : null,
  });
}
let companyNewsCacheVersion = -1;
const companyNewsCache = new Map();

// Pre-indexed review evidence counters & lookup maps
const reviewProductById = new Map(reviewEvidence.products.map(p => [p.id, p]));
const reviewCoveredPlatformCount = new Set(reviewEvidence.products.map(p => p.platform)).size;
let reviewTotalCount = 0, reviewRecentCount = 0;
for (const p of reviewEvidence.products) {
  reviewTotalCount += p.reviewRecords.length;
  for (const r of p.reviewRecords) {
    if (r.date >= reviewEvidence.window.from && r.date <= reviewEvidence.window.to) reviewRecentCount++;
  }
}
const policyPlatformSearchObjs = new Map();

function createRecordId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return 'rec-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
}

function machineTypeName(id) { const type = machineTypeById.get(id); return type ? bilingualName(type.en, type.zh) : ''; }
function machineOverview(compact = false) {
  if (compact) return `<section class="machine-overview" aria-label="咖啡机六大类"><p class="data-note">6 大类 · ${machineClassification.systemProfiles.length} 个耗材系统目录 · ${research.machines.length} 个具体机型档案；文章数量另计。<a href="#wiki/coffee-machine-map">分类全景说明 →</a></p><nav class="machine-type-filters" aria-label="设备类型快捷入口">${machineClassification.categories.map(c => `<a class="panel machine-type-card ${researchState.machineType === c.id ? 'selected' : ''}" href="#research/type-${c.id}" ${researchState.machineType === c.id ? 'aria-current="page"' : ''}><b>${esc(bilingualName(c.en, c.zh))}</b><small>${(machinesByType.get(c.id) || []).length} 个型号</small></a>`).join('')}</nav><p class="data-note"><a href="#wiki/manual-brewing-equipment">Brewing Equipment（手动冲煮器具）→</a></p></section>`;
  return `<section class="machine-overview" aria-label="咖啡机六大类"><div class="section-head"><div><h3>先选设备类型，再查系统与具体型号</h3><p>6 大类 · ${machineClassification.systemProfiles.length} 个耗材系统目录 · ${research.machines.length} 个具体机型档案；文章数量另计。</p></div><a class="pill" href="#research/compatibility">查看全部 ${research.machines.length} 个机型 →</a></div><div class="machine-type-grid">${machineClassification.categories.map(c => { const models = machinesByType.get(c.id) || []; return `<article class="panel machine-type-card"><small>${models.length} 个已收录型号</small><h3><a href="#research/type-${c.id}">${esc(bilingualName(c.en, c.zh))}</a></h3><p>${esc(c.desc)}</p><p class="data-note">${c.subtypes.map(esc).join(' · ')}</p><p class="data-note">已录入：${models.slice(0, 3).map(m => esc(m.name)).join('、')}${models.length > 3 ? '等' : ''}</p><div class="machine-card-links"><a class="text-link" href="#research/type-${c.id}">查看本类机型 →</a><a class="text-link" href="#wiki/${c.guide}">分类与配件说明 →</a></div></article>`; }).join('')}</div><p class="data-note">家用／办公室／商用、台式／便携／嵌入式和多用途是独立筛选条件。<a href="#wiki/manual-brewing-equipment">Brewing Equipment（手动冲煮器具）→</a></p></section>`;
}
function resetMachineFilters(type = 'all') {
  Object.assign(researchState, { machineType: type, system: 'all', machineBrand: 'all', machineUse: 'all', machineForm: 'all', machineInput: 'all' });
}
let cachedMachineSystemDirHtml = '';
function machineSystemDirectory() {
  if (!cachedMachineSystemDirHtml) {
    cachedMachineSystemDirHtml = `<details class="machine-system-directory"><summary>${machineClassification.systemProfiles.length} 个胶囊／软包系统目录与证据入口</summary><p class="data-note">系统目录与具体型号分开计数；下方显示本次已收录型号数，不代表市场在售数量或销量。</p><div class="machine-system-grid">${machineClassification.systemProfiles.map(s => { const count = (machinesBySystem.get(s.id) || []).length; return `<section class="panel"><h3>${esc(research.systems[s.id])}</h3><small>${esc(s.brand)} · 已录入 ${count} 个型号${count ? '' : '（具体机型待补录）'}</small><p>${esc(s.note)}</p><button class="text-link" data-machine-system="${s.id}">查看该系统已收录机型 →</button>${researchRefs(s.refs)}</section>`; }).join('')}</div>${machineClassification.emerging.map(s => `<p class="data-note"><a href="#wiki/${s.article}">${esc(research.systems[s.id])} →</a> ${esc(s.note)}</p>`).join('')}</details>`;
  }
  return cachedMachineSystemDirHtml;
}
const machineCardCache = new WeakMap();
function machineCard(m) {
  let cached = machineCardCache.get(m);
  if (cached !== undefined) return cached;
  cached = `<article class="panel research-card machine-card">${officialImage(m.image, true)}<span class="tag">${esc(machineTypeName(m.machineType))}</span><h2><a href="#research/machine-${m.id}">${esc(bilingualName(m.name, m.zh))}</a></h2><small>${esc(m.brand)}${m.system ? ' · ' + esc(research.systems[m.system]) : ''}</small><p><b>原厂耗材／说明</b> ${esc(m.factory)}</p><div class="evidence-badges">${m.uses.map(u => `<span>${esc(machineClassification.uses[u])}</span>`).join('')}<span>${esc(machineClassification.forms[m.form])}</span>${m.multiInput ? '<span>多用途：有附加条件</span>' : ''}</div>${m.multiInputNote ? `<p class="data-note">${esc(m.multiInputNote)}</p>` : ''}<p class="research-boundary">${esc(m.boundary)}</p>${m.price ? `<p class="research-price">${m.price.amount.toFixed(2)} ${esc(m.price.currency)}<small>${esc(m.price.pack)} · 官网报价读取 ${m.price.observedOn}<br>${esc(m.price.basis)}</small></p>` : m.availability ? `<p class="data-note">${esc(m.availability)}</p>` : ''}<p class="data-note">官网资料已收录 · 第三方配件待实测</p><a class="text-link" href="#research/machine-${m.id}">查看型号、配件边界与原文 →</a></article>`;
  machineCardCache.set(m, cached);
  return cached;
}
function machineDirectory() {
  const s = researchState;
  const rows = research.machines.filter(m => (s.machineType === 'all' || m.machineType === s.machineType) && (s.system === 'all' || m.system === s.system) && (s.machineBrand === 'all' || m.brand === s.machineBrand) && (s.machineUse === 'all' || m.uses.includes(s.machineUse)) && (s.machineForm === 'all' || m.form === s.machineForm) && (s.machineInput === 'all' || (s.machineInput === 'multi' ? m.multiInput : m.inputs.includes(s.machineInput))) && match(m));
  const options = (label, id, values, value) => `<label>${label}<select id="${id}">${commerceOptions({ all: '全部', ...values }, value)}</select></label>`;
  const chosen = machineTypeById.get(s.machineType);
  const system = systemProfileById.get(s.system);
  return machineOverview(true) + `<section class="machine-browser" aria-label="具体机型目录"><div class="section-head"><div><h2>具体机型与配件边界</h2><p>分类核对 ${machineClassification.checkedOn} · 原有型号保留，按完整型号逐条查阅。</p></div></div><div class="research-toolbar machine-toolbar">${options('设备类型', 'machine-type', machineCategorySelectMap, s.machineType)}${options('耗材系统', 'research-system', research.systems, s.system)}${options('品牌', 'machine-brand', machineBrandsMap, s.machineBrand)}${options('用途', 'machine-use', machineClassification.uses, s.machineUse)}${options('机身形态', 'machine-form', machineClassification.forms, s.machineForm)}${options('原料／多用途', 'machine-input', { ...machineClassification.inputs, multi: 'Multi-input（多用途，含另售适配条件）' }, s.machineInput)}<button class="pill" data-machine-reset>重置机型筛选</button></div><p class="machine-result" role="status">筛选结果：${rows.length} / ${research.machines.length} 个具体机型${chosen ? ' · ' + esc(chosen.zh) : ''}</p>${chosen ? `<p class="scope-note">${esc(chosen.desc)} <a href="#wiki/${chosen.guide}">阅读本类原理与配件说明 →</a></p>` : ''}<div class="research-card-grid">${rows.map(machineCard).join('') || empty('当前条件下没有已录入机型', '可重置筛选或查看下方官方系统目录。未录入不表示市场没有对应机器。')}</div>${!rows.length && system ? researchRefs(system.refs) : ''}</section><p class="scope-note">机型销量：当前未取得这 ${research.machines.length} 个具体型号的全球总销量及逐国销量。家庭保有量、品牌出货量、营收和整厂产能与型号销量分别记录。</p>` + machineSystemDirectory();
}
function bilingualName(english, chinese) { return chinese ? `${english}（${chinese}）` : english; }
function companyName(company) { return bilingualName(company.en, company.zh); }
function officialImage(id, compact = false) {
  const image = window.COFFEE_CONTENT.visuals.images[id]; if (!image) return '';
  return `<figure class="official-figure ${compact ? 'compact' : ''}"><a class="official-photo" href="./${esc(image.file)}" target="_blank" rel="noopener noreferrer" aria-label="查看原图：${esc(image.subject)}"><img src="./${esc(image.file)}" alt="${esc(image.subject)} · ${esc(image.owner)} 官方${image.kind === 'manual' ? '说明书图' : image.kind === 'recall' ? '监管公告识别图' : '产品图'}" width="${image.width}" height="${image.height}" loading="lazy" decoding="async" fetchpriority="low"></a><figcaption>${esc(image.subject)}<br><a href="${esc(image.source)}" target="_blank" rel="noopener noreferrer">${esc(image.owner)} 官方出处${image.page ? ' · 第 ' + image.page + ' 页' : ''} ↗</a></figcaption></figure>`;
}
function officialGallery(ids = []) { return ids.length ? `<div class="official-gallery">${ids.map(id => officialImage(id)).join('')}</div>` : ''; }
function officialCatalog(category) { const rows = (research.catalog || []).filter(p => p.category === category && match(p)); if (!rows.length) return ''; return `<section class="official-catalog"><h3>官方产品实物参考</h3><p class="data-note">对应品牌与具体产品的官方图片；保留型号／规格，不据图片推定兼容性、产地、销量或性能。</p><div class="research-card-grid">${rows.map(p => `<article class="panel catalog-card">${officialImage(p.image, true)}<h3>${esc(bilingualName(p.name, p.zh))}</h3><p>${esc(p.note)}</p><a class="text-link" href="${esc(p.source)}" target="_blank" rel="noopener noreferrer">核对官方产品页 ↗</a></article>`).join('')}</div></section>`; }
function researchUrl(value) { try { const u = new URL(value); return u.protocol === 'https:' && !u.username && !u.password; } catch { return false; } }
const notebookKinds = { test: '机型兼容实测', issue: '消费者问题', beans: '豆粉实验', supply: '配件与供应链', market: '竞品变化' };
const notebookEvidence = { self: '亲自实测／本店匿名记录', manufacturer: '原厂声明', supplier: '供应商声明', customer: '消费者公开评论', platform: '平台公开观察' };
const notebookFields = {
  test: [['result', '测试结果：通过／不通过／有条件／未完成'], ['control', '原厂耗材对照与测试条件'], ['cycles', '本次完成循环次数', 'number'], ['closure', '闭合、识别与排出情况'], ['excluded', '已发现不兼容型号／条件']],
  issue: [['problem', '问题：漏水／卡机／淡／渣／清洗／盖膜等'], ['conditions', '机型、产品、用法与发生条件'], ['samples', '此次观察的总样本数（未知留空）', 'number'], ['affected', '其中问题件数（未知留空）', 'number'], ['resolution', '处理、退货原因与产品改进']],
  beans: [['batch', '豆种／产区与批次'], ['roast', '烘焙度／烘焙日期'], ['grind', '磨豆机型号与研磨设置'], ['dose', '装粉质量（g）', 'number'], ['yield', '出液质量（g）', 'number'], ['seconds', '出液时间（秒）', 'number'], ['cleaning', '清洗方式与对照结果']],
  supply: [['part', '盖膜／密封圈／漏斗／压粉器／清洗／收纳等'], ['material', '材料、尺寸与供应商'], ['moq', '最小采购量与单位'], ['lead', '交期与采购条件'], ['cost', '报价、币种、数量与税运费口径'], ['life', '已观察寿命、循环次数与失效条件'], ['bundle', '组合销售与售后问题']],
  market: [['asin', 'ASIN／平台商品 ID'], ['variant', '系统、包装、规格与变体'], ['price', '观察标价、币种、促销与税运费'], ['lower', '页面购买量下限提示（原样抄录）'], ['window', '购买量提示的统计窗口'], ['reviews', '评论数／评分／观察到的变化'], ['launch', '新品状态、公开日期与待核验项']]
};
let notebookKind = 'test', notebookMessage = '', notebookRows = [];
function validNotebook(row) {
  if (!row || typeof row !== 'object' || !Object.hasOwn(notebookKinds, row.kind) || !Object.hasOwn(notebookEvidence, row.evidenceType)) return false;
  if (typeof row.id !== 'string' || !/^[a-zA-Z0-9-]{8,80}$/.test(row.id) || typeof row.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(row.date) || !Number.isFinite(Date.parse(row.date)) || new Date(row.date).toISOString().slice(0, 10) !== row.date || row.date > localDate(new Date())) return false;
  for (const key of ['item', 'machine', 'market', 'evidence', 'source', 'summary']) if (typeof row[key] !== 'string' || row[key].length > 2000) return false;
  if (!row.item.trim() || !row.evidence.trim() || !row.summary.trim() || !countryByCode.has(row.market)) return false;
  if (['test', 'issue', 'beans'].includes(row.kind) && !row.machine.trim()) return false;
  if (row.source && !researchUrl(row.source) || row.evidenceType !== 'self' && !researchUrl(row.source)) return false;
  if (!row.fields || typeof row.fields !== 'object' || Array.isArray(row.fields)) return false;
  if (Object.keys(row.fields).some(key => !notebookFields[row.kind].some(([id]) => key === id))) return false;
  for (const [key, , type] of notebookFields[row.kind]) { const value = row.fields[key]; if (value !== undefined && (typeof value !== 'string' || value.length > 1500 || type === 'number' && value !== '' && (!Number.isFinite(Number(value)) || Number(value) < 0 || Number(value) > 1e9))) return false; }
  const n = row.fields; if (row.kind === 'issue' && n.samples && n.affected && Number(n.affected) > Number(n.samples)) return false;
  return true;
}
function cleanNotebook(row) { return { ...Object.fromEntries(['id', 'kind', 'date', 'item', 'machine', 'market', 'evidenceType', 'evidence', 'source', 'summary'].map(key => [key, row[key]])), fields: Object.fromEntries(notebookFields[row.kind].map(([key]) => [key, row.fields[key] || ''])) }; }
// Fault-tolerant storage load: retain all valid records instead of wiping the whole notebook if 1 entry is corrupted
try {
  const saved = JSON.parse(localStorage.getItem('coffee-research-notebook-v1') || '[]');
  if (Array.isArray(saved)) notebookRows = saved.filter(validNotebook).slice(0, 300).map(cleanNotebook);
} catch {}
function persistNotebook() { try { localStorage.setItem('coffee-research-notebook-v1', JSON.stringify(notebookRows)); return true; } catch { return false; } }
function researchNotebook() {
  const rows = notebookRows.filter(match).sort((a, b) => b.date.localeCompare(a.date));
  const kindCounts = {};
  for (const r of notebookRows) kindCounts[r.kind] = (kindCounts[r.kind] || 0) + 1;
  const today = localDate(new Date());
  return `<p class="scope-note">这些是你的个人经营记录，保存在当前浏览器，不会上网发布。换电脑请导出 JSON 后导入；清理浏览器前请备份。请勿填写客户姓名、电话、订单号或账号密钥。</p><div class="evidence-badges">${Object.entries(notebookKinds).map(([id, label]) => `<span>${label} ${kindCounts[id] || 0} 条</span>`).join('')}</div><section class="panel research-record"><h2>新增真实记录</h2><p class="data-note">无真实数据时保持为空。通过／不通过结论仅限所记录的产品、机器、批次和条件；不自动写入公共兼容结论。</p><form id="research-notebook" class="commerce-form"><label>记录类型<select id="notebook-kind" name="kind">${commerceOptions(notebookKinds, notebookKind)}</select></label><label>记录日期<input name="date" type="date" value="${today}" max="${today}" required></label><label>市场<select name="market"><option value="">选择实际市场</option>${commerceOptions(countrySelectMap, '')}</select></label><label>证据类别<select name="evidenceType">${commerceOptions(notebookEvidence, 'self')}</select></label><label>产品／版本／批次<input name="item" maxlength="2000" required></label><label>机器完整型号<input name="machine" list="notebook-machines" maxlength="2000" ${['test', 'issue', 'beans'].includes(notebookKind) ? 'required' : ''}></label><datalist id="notebook-machines">${research.machines.map(m => `<option value="${esc(m.brand + ' ' + m.name)}"></option>`).join('')}</datalist>${notebookFields[notebookKind].map(([key, label, type]) => `<label>${label}<input name="detail-${key}" ${type === 'number' ? 'type="number" min="0" max="1000000000" step="any"' : 'type="text" maxlength="1500"'}></label>`).join('')}<label class="commerce-keyword">证据定位：报告页码／本地文件名／匿名记录编号<input name="evidence" maxlength="2000" required></label><label class="commerce-keyword">原始 HTTPS 链接（亲自实测可留空）<input name="source" type="url" maxlength="2000" placeholder="https://…"></label><label class="notebook-summary">观察结论与仍未知的事项<textarea name="summary" rows="3" maxlength="2000" required></textarea></label><button class="primary" type="submit">保存经营记录</button></form></section><p class="research-status notebook-status" role="status">${esc(notebookMessage)}</p><div class="download-row"><button class="pill" data-notebook-export>导出经营记录 JSON</button><button class="pill" data-notebook-csv>导出经营记录 CSV</button><label class="pill">导入经营记录 JSON<input id="notebook-import" type="file" accept=".json,application/json"></label></div><section aria-label="已保存经营记录"><h2>已保存 ${notebookRows.length} 条 · 当前筛选 ${rows.length} 条</h2><p class="data-note">公开购买量提示是下限或区间，不能用下限乘标价冒充真实销售额；消费者问题没有总样本量时不计算发生率。</p>${rows.length ? rows.map(row => `<details class="panel notebook-entry"><summary>${esc(row.date)} · ${esc(notebookKinds[row.kind])} · ${esc(row.item)}</summary><p class="data-note">${esc(notebookEvidence[row.evidenceType])} · ${esc(window.COFFEE_CONTENT.commerce.countries[row.market] || row.market)} · ${esc(row.machine || '未涉及机器')}</p><p>${esc(row.summary)}</p><dl>${notebookFields[row.kind].filter(([key]) => row.fields[key]).map(([key, label]) => `<dt>${esc(label)}</dt><dd>${esc(row.fields[key])}</dd>`).join('')}</dl><p>证据：${esc(row.evidence)} ${row.source ? `<a href="${esc(row.source)}" target="_blank" rel="noopener noreferrer">原始链接 ↗</a>` : ''}</p><button class="text-link" data-notebook-delete="${row.id}">删除这条本地记录</button></details>`).join('') : empty('尚无真实经营记录', '填写上方表格，或从另一台电脑导入你的记录。')}</section>`;
}
function countryEvidence() { return `<section class="panel research-record"><h2>已核对的国别指标</h2><p class="data-note">每项保留国家、实际统计期、单位、调查对象与来源。尚未收录同口径数据的国家不填估算排名；当地可填充胶囊的价格区间仍需用竞品记录建立。</p>${metricTable(year.metrics.filter(m => ['美国', '德国', '加拿大'].includes(m.region) && !m.subject.includes('KDP')))}</section>`; }
function companyEvidence(c) { const metrics = year.metrics.filter(m => c.id === 'nestle' ? m.subject.includes('Nespresso') : c.id === 'kdp' ? m.subject.includes('KDP') : c.id === 'lavazza' ? m.subject.includes('拉瓦萨') : false); return metrics.length ? `<h3>已核对的经营数据 · 保留原统计口径</h3>${metricTable(metrics)}` : ''; }
function researchProgress() { return `<details class="panel research-record"><summary>昨天的优化清单：已完成什么、还缺什么</summary>${table(['方向', '本版进度', '下一步真实资料'], research.progress.map(r => [r.name, r.status, r.next]), '研究改进进度')}</details>`; }
function eventBusinessReading(item) { const r = research.readings?.[item.id]; if (!r) return ''; return `<section class="panel event-reading"><h2>经营阅读卡</h2><dl><dt>可能影响的系统／产品</dt><dd>${esc(r.products)}</dd><dt>对经营的可能影响 · 本站推论</dt><dd>${esc(item.impact)}</dd><dt>可以做的核对</dt><dd>${esc(r.action)}</dd><dt>仍不能确认</dt><dd>${esc(r.unknown)}</dd></dl><p class="data-note">事实及原始证据见下文。经营推论没有自动转为已发生的销量变化。</p></section>`; }
const validObsMarkets = new Set(['US', 'DE', 'FR', 'IT', 'ES', 'NL', 'GB']);
function validObservation(value) {
  if (!value || typeof value !== 'object') return false;
  return productById.has(value.product) && validObsMarkets.has(value.market) && typeof value.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value.date) && Number.isFinite(Date.parse(value.date)) && new Date(value.date).toISOString().slice(0, 10) === value.date && value.date <= localDate(new Date()) && Number.isFinite(value.price) && value.price >= 0 && value.price <= 1e9 && typeof value.currency === 'string' && /^[A-Z]{3}$/.test(value.currency) && typeof value.variant === 'string' && value.variant.trim().length > 0 && value.variant.length <= 200 && typeof value.source === 'string' && value.source.length <= 2000 && researchUrl(value.source);
}
function observationKey(row) { return [row.product, row.market, row.date, row.currency, row.variant].join('|'); }
try {
  const saved = JSON.parse(localStorage.getItem('coffee-research-watch-v1') || '{}');
  if (Array.isArray(saved.tracked)) researchState.tracked = [...new Set(saved.tracked.filter(id => productById.has(id)))];
  if (Array.isArray(saved.observations)) researchState.observations = saved.observations.filter(validObservation).slice(0, 500);
} catch {}
function persistResearch() { try { localStorage.setItem('coffee-research-watch-v1', JSON.stringify({ tracked: researchState.tracked, observations: researchState.observations })); return true; } catch { return false; } }
function researchRefs(keys) { return `<div class="source-links">${(keys || []).map(key => { const s = research.sources[key]; return s ? `<a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)} ↗ <small>${esc(s.type)}</small></a>` : ''; }).join('')}</div>`; }
function policyDirectory() {
  const platforms = sortedCommercePlatforms().filter(p => {
    if (!currentQueryLower()) return true;
    let obj = policyPlatformSearchObjs.get(p.id);
    if (!obj) { obj = { platform: p.name, profile: commerceGuidebook.profiles[p.id] }; policyPlatformSearchObjs.set(p.id, obj); }
    return match(obj);
  });
  return `<p class="scope-note">国际政策按地区、状态、发布日、生效日与核对日建立档案；新闻记录变化，档案用于查阅适用规则。平台规则复用现有 26 平台的官方入口与入驻费用说明。当前国际税费首批收录欧盟；其他市场尚未逐项核实。此页为人工核对快照，没有新增云端自动采集。</p><div class="download-row"><button class="pill" data-policy-scroll="policy-international">国际政策与税费 ↓</button><button class="pill" data-policy-scroll="policy-platforms">平台政策与费用 ↓</button><button class="pill" data-policy-scroll="policy-materials">材料与产品风险 ↓</button><a class="pill" href="#news">查看热点变化 →</a></div>
    <section id="policy-international" aria-label="国际政策与税费"><div class="section-head"><h2>国际政策与税费</h2></div><div class="research-card-grid">${research.policies.filter(match).map(p => `<article class="panel policy-card"><span class="tag">${esc(p.area)}</span><h3>${esc(p.name)}</h3><dl><dt>政策状态</dt><dd>${esc(p.status)}</dd><dt>发布／修订</dt><dd>${esc(p.publishedOn)}</dd><dt>生效／计划时间</dt><dd>${esc(p.effectiveOn)}</dd><dt>最近核对</dt><dd>${esc(p.checkedOn)}</dd><dt>官方规则简述</dt><dd>${esc(p.fact)}</dd><dt>对胶囊及配件卖家的影响</dt><dd>${esc(p.action)}</dd><dt>仍需确认</dt><dd>${esc(p.unknown)}</dd></dl>${researchRefs(p.refs)}</article>`).join('') || empty('没有匹配的政策档案')}</div></section>
    <section id="policy-platforms" aria-label="平台政策与费用"><div class="section-head"><div><h2>平台政策与费用</h2><p>复用现有档案 · 核对 ${esc(commerceGuidebook.checkedOn)}。各平台／国家条款分别适用，佣金不能当作税率。</p></div></div><div class="store-table-scroll"><table class="policy-platform-table"><caption>入驻身份、运营模式、费用及官方规则入口</caption><thead><tr><th>平台／适用市场</th><th>个人／企业／中国卖家</th><th>运营模式</th><th>规则与费用</th><th>官方入口</th></tr></thead><tbody>${platforms.map(p => { const g = commerceGuidebook.profiles[p.id], s = commerceGuidebook.sources[g.rulesRef]; return `<tr><th scope="row">${esc(p.name)}<small>${esc(g.market)}</small></th><td>${esc(g.individual)}<br>${esc(g.business)}<br>${esc(g.china)}</td><td>${esc(g.models.join('；'))}</td><td><a href="#commerce/${p.id}">入驻规则与费用（简述） →</a></td><td><a href="${esc(s?.url || p.home)}" target="_blank" rel="noopener noreferrer">${esc(s?.name || p.name)} ↗</a></td></tr>`; }).join('')}</tbody></table></div></section><div class="section-head" id="policy-materials"><h2>材料与产品风险</h2></div>`;
}
const reviewPlatformLabels = { amazon: 'Amazon（亚马逊）', ebay: 'eBay（易贝）', temu: 'Temu（海外购物平台）', shein: 'SHEIN（希音）', aliexpress: 'AliExpress（速卖通）', tiktok: 'TikTok Shop（电商）', 'google-ads': 'Google Ads（谷歌广告）', ozon: 'Ozon（俄罗斯电商）', dhgate: 'DHgate（敦煌网）', jumia: 'Jumia（非洲电商）', allegro: 'Allegro（波兰电商）', lazada: 'Lazada（来赞达）', shopee: 'Shopee（虾皮）', 'mercado-libre': 'Mercado Libre（美客多）', cdiscount: 'Cdiscount（法国电商）', wish: 'Wish（电商）', emag: 'eMAG（罗马尼亚电商）', wildberries: 'Wildberries（俄罗斯电商）', yandex: 'Yandex Market（俄罗斯电商）', rakuten: 'Rakuten（乐天）', walmart: 'Walmart（沃尔玛）', otto: 'OTTO（奥托）', alibaba: 'Alibaba.com（阿里巴巴国际站）', coupang: 'Coupang（酷澎）' };
function reviewPlatform(id) { return reviewPlatformLabels[id] || id; }
const reviewPlatformSelectMap = { all: `全部 ${reviewEvidence.platforms.length} 个平台`, ...Object.fromEntries(reviewEvidence.platforms.map(p => [p.id, reviewPlatform(p.id)])) };

function renderCountry(code) {
  const c = countryByCode.get(code), reports = reviewEvidence.reports.filter(r => r.countries.includes(code));
  if (!c) { page.innerHTML = researchHeader('context') + empty('没有找到这个国家档案'); return; }
  document.title = c.name + ' · 国家市场档案 · 咖啡产业观察';
  page.innerHTML = researchHeader('context') + `<article class="document country-detail"><a class="back-link" href="#research/context">← 返回国家与集团</a><span class="eyebrow">${esc(code)} · 核对 ${esc(reviewEvidence.checkedOn)}</span><h2>${esc(c.name)} · 市场消费与经营数据</h2><p>${esc(c.focus)}</p><p class="scope-note">按原统计期保留历史基准，不把旧报告改称近一年新消息。具体可填充产品的当地销量、销售额与成交价格仍未取得，空缺不填估算。</p>${reports.map(r => `<section class="panel country-report"><h3>${esc(r.title)}</h3><dl><dt>资料发布</dt><dd>${esc(r.published)}</dd><dt>实际统计期</dt><dd>${esc(r.period)}</dd><dt>原文定位</dt><dd>${esc(r.location)}</dd><dt>数据性质</dt><dd>${esc(r.quality)}</dd></dl>${table(['指标', '数值与单位', '对象与分母'], r.facts.filter(f => f.country === code).map(f => [f.label, String(f.value) + ' ' + f.unit, f.note]), c.name + '报告指标')}<ul>${r.caveats.map(note => `<li>${esc(note)}</li>`).join('')}</ul><a class="text-link" href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">核对原始报告／协会网页 ↗</a></section>`).join('')}<section class="panel country-report"><h3>下一步应补的经营证据</h3><p>${esc(c.gap)}</p><p>按当地站点、具体系统和包装记录价格、运费、税费与观察日期；消费者评论与真实销量分开。饮用杯数、咖啡吨数与胶囊颗数不互换。</p><a class="pill" href="#research/reviews">查看现有平台评论 →</a> <a class="pill" href="#research/records">记录真实当地样本 →</a></section></article>`;
}
function inReviewPeriod(row) { return reviewState.period === 'all' || row.date >= reviewEvidence.window.from && row.date <= reviewEvidence.window.to; }
function selectedReviewData() {
  const products = [];
  const productIds = new Set();
  for (let i = 0; i < reviewEvidence.products.length; i++) {
    const p = reviewEvidence.products[i];
    if (reviewState.platform !== 'all' && p.platform !== reviewState.platform) continue;
    if (reviewState.system !== 'all' && p.system !== reviewState.system) continue;
    if (reviewState.type !== 'all' && p.type !== reviewState.type) continue;
    if (!match(p)) continue;
    products.push(p);
    productIds.add(p.id);
  }
  const cases = [];
  const casesByProduct = new Map();
  for (let i = 0; i < reviewEvidence.cases.length; i++) {
    const c = reviewEvidence.cases[i];
    if (!productIds.has(c.product)) continue;
    if (!inReviewPeriod(c)) continue;
    if (reviewState.pain !== 'all' && !c.tags.includes(reviewState.pain)) continue;
    cases.push(c);
    let bucket = casesByProduct.get(c.product);
    if (!bucket) { bucket = []; casesByProduct.set(c.product, bucket); }
    bucket.push(c);
  }
  return {
    products: reviewState.pain === 'all' ? products : products.filter(p => casesByProduct.has(p.id)),
    cases,
    casesByProduct,
  };
}
const reviewCaseCache = new WeakMap();
function reviewCase(c) {
  let cached = reviewCaseCache.get(c);
  if (cached !== undefined) return cached;
  cached = `<article class="review-case"><div class="card-top"><span>${esc(c.date)} · ${c.rating === null ? '星级未取得' : c.rating + ' / 5 星'}</span><span class="tag">${c.date < reviewEvidence.window.from ? '历史补充' : '近一年'}</span></div><p>${esc(c.summary)}</p><div class="evidence-badges">${c.tags.map(t => `<span>${esc(reviewEvidence.painTypes[t])}</span>`).join('')}</div><dl><dt>评论中的机器／条件</dt><dd>${esc(c.machine)}</dd><dt>评论规格</dt><dd>${esc(c.variant)}</dd><dt>可做的产品核对 · 本站推论</dt><dd>${esc(c.action)}</dd></dl><p class="data-note">${esc(c.evidence)}${c.incentivized ? '；平台标记为激励评论' : ''}；${c.verified ? '页面标记已验证购买' : '未取得验证购买标记'}。评论者所在地：${esc(c.reviewCountry)}。</p><a class="text-link" href="${esc(c.url)}" target="_blank" rel="noopener noreferrer">核对这条原始评论 · ${esc(c.locator || c.id)} ↗</a></article>`;
  reviewCaseCache.set(c, cached);
  return cached;
}
function reviewProduct(p, casesOrMap) {
  const records = reviewState.period === 'all' ? p.reviewRecords : p.reviewRecords.filter(inReviewPeriod);
  const rawCases = casesOrMap instanceof Map ? (casesOrMap.get(p.id) || []) : casesOrMap.filter(c => c.product === p.id);
  const selected = rawCases.length > 1 ? rawCases.slice().sort((a, b) => b.date.localeCompare(a.date)) : rawCases;
  const ranking = p.ranking ? `公开品类榜 #${p.ranking.position} · ${p.ranking.category}` : '候选样本 · 无销量排名依据';
  return `<details class="panel review-product" data-review-product="${esc(p.id)}"><summary><span class="tag">${esc(reviewPlatform(p.platform))} · ${esc(p.market)} · ${esc({ reusable: '可填充胶囊／滤杯', prefilled: '预装胶囊', accessories: '配件／耗材' }[p.type])}</span><h2>${esc(bilingualName(p.name, p.zh))}</h2><small>${esc(ranking)}</small><p>${records.length} 条当前期间可见评论（累计取得 ${p.reviewRecords.length} 条） · ${selected.length} 条已整理案例</p></summary><p class="data-note">商品 ID：${esc(p.itemId)} · 系统为商品声明：${esc(research.systems[p.system])} · 核对 ${esc(p.checkedOn)}</p><p>${esc(p.selection)}</p><p class="data-note">${esc(p.brandStore)} · ${esc(p.seller)}</p>${p.listedRating ? `<p>页面总评分 ${p.listedRating} / 5${p.listedCount ? ' · ' + intNumFmt.format(Number(p.listedCount)) + ' 个评级' : ''}。总评级数不等于本轮取得的文字评论数。</p>` : ''}${p.listedWrittenCount !== undefined ? `<p class="data-note">该索引时点显示 ${p.listedWrittenCount} 条文字评论；本站仅保存实际读到的部分，跨时点数值可能变化。</p>` : ''}<p class="data-note">${esc(p.priceNote)} · ${esc(p.reviewAccess)}</p><div class="download-row"><a class="pill" href="${esc(p.source)}" target="_blank" rel="noopener noreferrer">核对具体商品 ↗</a>${p.ranking ? `<a class="pill" href="${esc(p.ranking.url)}" target="_blank" rel="noopener noreferrer">核对原始榜单 ↗</a>` : ''}</div>${selected.length ? selected.map(reviewCase).join('') : `<p class="scope-note">${records.length ? '这批可见评论中尚无本站整理的具体问题案例；不表示产品没有问题。' : '当前期间未取得可见评论正文；若累计已有历史评论，可切换“全部已取得评论”查看。'}</p>`}${records.length ? `<details class="review-index"><summary>查看本轮 ${records.length} 条评论的日期、评分与原文定位</summary><div>${records.map(r => `<a href="${esc(r.url)}" target="_blank" rel="noopener noreferrer">${esc(r.date)} · ${r.rating === null ? '星级未取得' : r.rating + ' / 5'} · ${esc(r.locator || r.id)}${r.incentivized ? ' · 激励评论' : ''}</a>`).join('')}</div></details>` : ''}</details>`;
}
let cachedReviewCoverageHtml = '';
function getReviewCoverageHtml() {
  if (!cachedReviewCoverageHtml) {
    cachedReviewCoverageHtml = reviewEvidence.platforms.map(p => `<article class="panel review-platform"><h3>${esc(reviewPlatform(p.id))} · ${esc(p.market)}</h3><p><b>${esc(p.statusLabel)}</b></p><p>目标 ${p.targetProducts} · 核对 ${p.productCount} 个商品 · 取得 ${p.reviewCount} 条评论${p.productCount === 0 && p.candidateCount ? ' · 另找到 ' + p.candidateCount + ' 个未核对候选链接' : ''}</p><p class="data-note">${esc(p.note || '当前入口未取得可核对的商品评论，不能据此分析痛点。')}</p><small>本次检查 ${esc(p.checkedAt?.slice(0, 10) || reviewEvidence.checkedOn)}</small><br><a class="text-link" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">查看已检查的公开入口 ↗</a>${p.noticeURL ? `<br><a class="text-link" href="${esc(p.noticeURL)}" target="_blank" rel="noopener noreferrer">平台官方运营公告 ↗</a>` : ''}</article>`).join('');
  }
  return cachedReviewCoverageHtml;
}
function reviewDirectory() {
  const { products, cases, casesByProduct } = selectedReviewData();
  let read = 0;
  for (let i = 0; i < products.length; i++) {
    const recs = products[i].reviewRecords;
    if (reviewState.period === 'all') read += recs.length;
    else { for (let j = 0; j < recs.length; j++) if (inReviewPeriod(recs[j])) read++; }
  }
  return `<section class="review-intro"><span class="eyebrow">PUBLIC REVIEW EVIDENCE · ${esc(reviewEvidence.checkedOn)}</span><h2>从具体评论找到产品改进依据</h2><p>${esc(reviewEvidence.scope)}</p><div class="research-health"><div><small>已核对具体商品</small><b>${reviewEvidence.products.length}</b></div><div><small>取得可见评论</small><b>${reviewTotalCount}</b></div><div><small>其中近一年</small><b>${reviewRecentCount}</b></div><div><small>已整理具体案例</small><b>${reviewEvidence.cases.length}</b></div></div><p class="scope-note">${esc(reviewEvidence.method)} 现有记录来自 Amazon（美国）、eMAG（罗马尼亚）、Walmart（美国）、Cdiscount（法国）、eBay.com 和 Allegro（波兰）；尚未完成原 ${reviewEvidence.platforms.length} 个平台。<a href="#commerce">新补充的 6 个平台入口</a>尚未纳入本轮评论采集。Amazon 榜单为可重复使用咖啡滤器品类，不是店铺榜、全市场销量或纯胶囊市场排名。</p></section><div class="research-toolbar review-filters"><label>平台<select id="review-platform">${commerceOptions(reviewPlatformSelectMap, reviewState.platform)}</select></label><label>胶囊系统<select id="review-system">${commerceOptions({ all: '全部系统', ...research.systems }, reviewState.system)}</select></label><label>产品类型<select id="review-type">${commerceOptions({ all: '全部类型', reusable: '可填充胶囊／滤杯', prefilled: '预装胶囊', accessories: '配件／耗材' }, reviewState.type)}</select></label><label>问题分类<select id="review-pain">${commerceOptions({ all: '全部已整理案例', ...reviewEvidence.painTypes }, reviewState.pain)}</select></label><label>评论期间<select id="review-period">${commerceOptions({ year: '近一年 ' + reviewEvidence.window.from + '—' + reviewEvidence.window.to, all: '全部已取得评论（含历史补充）' }, reviewState.period)}</select></label></div><p class="review-selection" role="status">当前筛选：${products.length} 个商品 · ${read} 条可见评论 · ${cases.length} 条已整理案例。只对已转述案例分类，未对全部评论逐条编码；数量不能用来计算问题发生率。</p><div class="download-row"><button class="pill" data-review-export="cases">导出当前案例 CSV</button><button class="pill" data-review-export="coverage">导出 ${reviewEvidence.platforms.length} 平台采集进度 CSV</button><a class="pill" href="#research/lab">把问题转成测试 →</a></div><section class="review-actions"><h2>这批证据可以怎样用于产品</h2><div class="research-card-grid">${reviewEvidence.findings.map(f => `<article class="panel research-card"><h3>${esc(f.name)}</h3><p>${esc(f.action)}</p><small>当前已整理案例涉及 ${cases.filter(c => c.tags.some(t => f.tags.includes(t))).length} 条；同一案例可涉及多个问题。</small></article>`).join('')}</div></section><section class="review-products"><h2>具体商品与评论证据</h2><p class="data-note">展开商品查看中文转述与原文定位。跨变体、跨国家评论保留原标记；站点所在地不等于评论者所在地。未核对到品牌官方图片的商品暂用文字定位，不配相似产品图。</p>${products.map(p => reviewProduct(p, casesByProduct)).join('') || empty('当前条件没有已取得的评论商品', '下方列出了该平台的实际采集结果与卡点。')}</section><section class="review-coverage" id="review-coverage"><h2>${reviewEvidence.platforms.length} 平台覆盖与卡点</h2><p class="data-note">这是本轮公开入口访问结果。HTTP 拒绝或空壳页面不表示平台没有相关商品。OTTO 已找到候选链接，详情未成功读取，因此不计为已核对商品。</p><div class="research-card-grid">${getReviewCoverageHtml()}</div></section>`;
}
function reviewCSV(kind) {
  const cell = value => '"' + String(value ?? '').replace(/^[\s]*[=+@-]/, "'$&").replaceAll('"', '""') + '"';
  const rows = kind === 'coverage'
    ? [['平台', '市场', '核对日期', '目标商品', '已核对商品', '取得评论', '状态', '限制', '入口'], ...reviewEvidence.platforms.map(p => [reviewPlatform(p.id), p.market, reviewEvidence.checkedOn, p.targetProducts, p.productCount, p.reviewCount, p.statusLabel, p.note, p.url])]
    : [['平台', '站点', '商品ID', '英文名称', '中文说明', '系统声明', '评论日期', '评分', '变体', '评论者所在地', '问题分类', '中文转述', '机器条件', '核对建议', '证据类别', '激励评论标记', '原文定位', '原文'], ...selectedReviewData().cases.map(c => { const p = reviewProductById.get(c.product); return p ? [reviewPlatform(p.platform), p.market, p.itemId, p.name, p.zh, research.systems[p.system], c.date, c.rating, c.variant, c.reviewCountry, c.tags.map(t => reviewEvidence.painTypes[t]).join('；'), c.summary, c.machine, c.action, c.evidence, c.incentivized ? '平台标记为激励评论' : '未取得此标记', c.locator || c.id, c.url] : null; }).filter(Boolean)];
  downloadResearch('coffee-review-' + kind + '-' + reviewEvidence.checkedOn + '.csv', '\uFEFF' + rows.map(r => r.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
}
document.addEventListener('change', event => { if (event.target.id?.startsWith('review-')) { const key = event.target.id.slice(7); if (Object.hasOwn(reviewState, key)) { reviewState[key] = event.target.value; renderResearch('reviews'); } } });
document.addEventListener('click', event => { const b = event.target.closest('[data-review-export]'); if (b) reviewCSV(b.dataset.reviewExport); });
function researchNav(tab) { return `<nav class="research-tabs" aria-label="胶囊研究栏目">${Object.entries(researchTabs).map(([id, name]) => `<a class="pill ${tab === id ? 'active' : ''}" href="#research/${id}" ${tab === id ? 'aria-current="page"' : ''}>${name}</a>`).join('')}</nav>`; }
function researchHeader(tab) {
  const company = tab === 'companies';
  return heading(researchTabs[tab] || '机型档案', company ? '从企业归属、品牌关系到报告类型，找到可追溯的官方披露。' : '从系统、机型、竞品与使用问题，形成可追溯的经营资料。', 'CAPSULE RESEARCH') + researchNav(tab) + (company ? `<p class="scope-note">企业资料核对 ${companies.checkedOn} · ${companies.entries.length} 份独立档案 · 国内 ${domesticCompanyCount} 份，国外 ${foreignCompanyCount} 份 · 同一企业可归入多个业务类别。</p>` : tab === 'reviews' ? `<p class="scope-note">评论快照 ${reviewEvidence.checkedOn} · ${reviewEvidence.products.length} 个商品 · ${reviewCoveredPlatformCount} 个平台已有可读记录 · 每条案例保留原文定位。</p>` : `<p class="scope-note">${tab === 'compatibility' ? '分类与新增型号核对：' + machineClassification.checkedOn : '资料核对：' + research.checkedOn} · ${research.machines.length} 个机型档案 · ${research.products.length} 个竞品／替代产品样本。${esc(research.scope)}</p>`);
}
function renderResearch(tab = 'compatibility') {
  if (tab === 'compatibility' || tab.startsWith('type-')) {
    if (researchState.machineRoute !== tab) { resetMachineFilters(tab.startsWith('type-') ? tab.slice(5) : 'all'); researchState.machineRoute = tab; }
    tab = 'compatibility';
  }
  document.title = (researchTabs[tab] || '机型档案') + ' · 咖啡产业观察';
  if (tab.startsWith('company-')) { renderCompany(tab.slice(8)); return; }
  if (tab.startsWith('machine-')) { renderMachine(tab.slice(8)); return; }
  if (tab.startsWith('country-')) { renderCountry(tab.slice(8)); return; }
  if (!researchTabs[tab]) { page.innerHTML = researchHeader('compatibility') + empty('没有找到这个研究栏目'); return; }
  let body = '';
  if (tab === 'companies') {
    body = companyDirectory();
  } else if (tab === 'reviews') {
    body = reviewDirectory();
  } else if (tab === 'compatibility') {
    body = machineDirectory();
  } else if (tab === 'watchlist') {
    const rows = research.products.filter(p => (researchState.system === 'all' || p.system === researchState.system) && match(p));
    body = `<div class="research-toolbar"><label>产品系统<select id="research-system">${commerceOptions({ all: '全部系统', ...research.systems }, researchState.system)}</select></label><label>观察目标市场<select id="research-market">${commerceOptions(countrySelectMap, researchState.market)}</select></label><span>我的观察清单：${researchState.tracked.length} 个 · 本地人工价格记录：${researchState.observations.length} 条</span></div><p class="data-note">目标市场用于生成当地检索入口，不表示产品已在该国销售。标价是有日期的品牌站快照；当地平台变体、税费、销量与成交金额尚未接入。观察清单和人工记录保存在当前浏览器，可导出文件后在另一台电脑导入。</p><div class="research-card-grid">${rows.map(productCard).join('') || empty()}</div>${observationForm()}${observationHistory()}<p class="research-status" role="status">${esc(researchState.message)}</p><div class="download-row"><button class="pill" data-research-export>导出我的观察清单</button><label class="pill">导入观察清单 JSON <input id="research-import" type="file" accept=".json,application/json"></label><a class="pill" href="#commerce">查看电商平台与胶囊商品 →</a></div>`;
  } else if (tab === 'weekly') {
    const brief = research.briefs.at(-1), weekNews = news.filter(n => n.date >= brief.from && n.date <= brief.to);
    body = `<section class="research-brief-head"><span class="eyebrow">${brief.from}—${brief.to}</span><h2>${esc(brief.title)}</h2><p>${esc(brief.basis)}</p><small>发布：${brief.issuedOn} · 人工编排 · 当前为第 1 期，未开启自动周报排程</small><button class="pill" data-research-brief>下载本期简报 Markdown</button></section><div class="research-story-grid">${brief.stories.map((s, i) => `<article class="panel research-card"><span class="eyebrow">观察 ${i + 1} · ${esc(s.period)}</span><h2>${esc(s.title)}</h2><dl><dt>可核对事实</dt><dd>${esc(s.fact)}</dd><dt>本站经营解读</dt><dd>${esc(s.analysis)}</dd><dt>建议动作</dt><dd>${esc(s.action)}</dd><dt>仍待核验</dt><dd>${esc(s.unknown)}</dd></dl>${researchRefs(s.refs)}</article>`).join('')}</div><div class="section-head"><div><h2>本期日期内已收录 ${weekNews.length} 条资讯</h2><p>这里按报道发布日期筛选；开业、收购等事件的实际发生日期可能更早。</p></div><a href="#news">全部热点 →</a></div>${weekNews.slice(0, 4).map(n => newsCard(n, true)).join('')}`;
  } else if (tab === 'context') {
    body = `<div class="section-head"><div><h2>七个市场，分别记录问题与数据缺口</h2><p>卡片是国别研究起点，尚未形成同口径的可填充胶囊市场规模排名。</p></div></div><div class="research-card-grid">${research.countries.filter(match).map(c => `<article class="panel research-card"><span class="eyebrow">${c.code}</span><h2>${esc(c.name)}</h2><p>${esc(c.focus)}</p><p><b>已有依据</b> ${esc(c.known)}</p><p class="research-boundary"><b>数据缺口</b> ${esc(c.gap)}</p>${researchRefs(c.refs)}<a href="#research/country-${c.code}" class="text-link">查看统计期、数字口径与原报告 →</a></article>`).join('')}</div><div class="section-head"><h2>企业披露与系统发展观察</h2><a href="#wiki/group-history">产业历史及集团百科 →</a></div><div class="research-card-grid">${research.groups.filter(match).map(g => `<article class="panel research-card"><h2><a href="#research/company-${g.companyId}">${esc(g.name)}</a></h2><p>${esc(g.focus)}</p><p class="research-boundary">${esc(g.boundary)}</p>${researchRefs(g.refs)}</article>`).join('')}</div>`;
    body += countryEvidence();
  } else if (tab === 'records') {
    body = researchNotebook();
  } else if (tab === 'risks') {
    body = policyDirectory() + `<p class="scope-note">以下是有原始出处的观察任务。核对日期 ${research.checkedOn}；具体商品的材料、批次、目标国家与适用性仍需逐项核验。</p><div class="research-card-grid">${research.risks.map(r => `<article class="panel research-card">${r.image ? officialImage(r.image, true) : ''}<span class="tag">${esc(r.area)}</span><h2>${esc(r.name)}</h2><dl><dt>官方依据／事实边界</dt><dd>${esc(r.fact)}</dd><dt>经营核对动作</dt><dd>${esc(r.action)}</dd><dt>未完成的核验</dt><dd>${esc(r.unknown)}</dd></dl>${researchRefs(r.refs)}</article>`).join('')}</div><a class="pill" href="#research/records">记录材料与供应商证据 →</a>`;
  } else if (tab === 'lab') {
    body = `<p class="scope-note">下列是待验证的问题假设与测试方案，不是已统计的消费者差评或本店退货原因。当前未导入你的售后数据，也没有虚构发生率。</p><div class="research-card-grid">${research.issues.filter(match).map(i => `<article class="panel research-card"><span class="tag">待验证假设</span><h2>${esc(i.name)}</h2><dl><dt>问题假设</dt><dd>${esc(i.hypothesis)}</dd><dt>如何记录与测试</dt><dd>${esc(i.test)}</dd><dt>可能的经营用途</dt><dd>${esc(i.business)}</dd></dl>${researchRefs(i.refs)}</article>`).join('')}</div><div class="download-row"><button class="pill" data-research-lab>下载空白实测 CSV 表</button><a class="pill" href="#wiki/beans-basics">豆粉与萃取背景 →</a><a class="pill" href="#wiki/reusable-economics">每杯成本计算 →</a></div>`;
  } else {
    const counts = new Map();
    let autoCount = 0;
    for (let i = 0; i < news.length; i++) {
      const item = news[i];
      if (!item.automatic) continue;
      autoCount++;
      const name = source[item.source]?.name || '公开信源';
      counts.set(name, (counts.get(name) || 0) + 1);
    }
    const max = Math.max(0, ...counts.values()), publish = document.querySelector('meta[name="coffee-built-at"]')?.content;
    body = `<div class="research-health"><div><small>研究资料核对</small><b>${research.checkedOn}</b></div><div><small>最近采集成功</small><b>${collection?.lastCollectedAt ? esc(new Date(collection.lastCollectedAt).toLocaleString('zh-CN')) : '快照未保存该时间'}</b></div><div><small>公开资讯快照</small><b>${collection?.mode === 'snapshot' ? esc(new Date(collection.exportedAt).toLocaleString('zh-CN')) : '本机接口实时读取'}</b></div><div><small>网页构建时间</small><b>${publish ? esc(new Date(publish).toLocaleString('zh-CN')) : '本机开发版'}</b></div></div><p class="scope-note">自动资讯 ${autoCount} 条；当前最大来源占 ${autoCount ? (max / autoCount * 100).toFixed(1) : '—'}%。另有 ${Object.keys(research.sources).length} 个研究引用资料入口，下方按证据类型列出；研究入口数量不代表自动采集覆盖数量。GitHub 版仍需发布同步，未运行云端采集。</p>${table(['自动资讯来源', '条目数'], [...counts].map(([name, count]) => [name, String(count)]), '自动资讯来源分布')}<div class="section-head"><h2>数据口径规则</h2></div><ol class="research-rules">${research.metricsRules.map(rule => `<li>${esc(rule)}</li>`).join('')}</ol><div class="section-head"><div><h2>官方与品牌研究资料</h2><p>本轮人工核对与资料入口；不代表已开启这些网站的自动抓取。</p></div></div><div class="research-source-list">${Object.entries(research.sources).filter(([, s]) => match(s)).map(([, s]) => `<article class="panel"><span class="tag">${esc(s.type)}</span><h3><a href="${esc(s.url)}" target="_blank" rel="noopener noreferrer">${esc(s.name)} ↗</a></h3><small>研究资料引用 · 核对日期 ${research.checkedOn}</small></article>`).join('')}</div>`;
  }
  if (tab === 'lab') body += `<section class="panel research-record"><h2>把真实问题变成可复用资料</h2><p>评论痛点页已收录实际平台评论与原始定位；这里仍保留为待测方案。记录机型实测、匿名售后问题、豆粉实验、配件寿命和竞品变化。</p><a class="pill" href="#research/reviews">查看已采集的评论痛点 →</a> <a class="pill" href="#research/records">打开我的经营记录 →</a></section>`;
  if (tab === 'sources') body = `${researchProgress()}${body}`;
  page.innerHTML = researchHeader(tab) + body;
}
function renderMachine(id) {
  const m = machineById.get(id);
  if (!m) { page.innerHTML = researchHeader('compatibility') + empty('未找到这个机型'); return; }
  document.title = m.name + ' · 机型档案 · 咖啡产业观察';
  page.innerHTML = researchHeader('compatibility') + `<article class="document research-machine"><a class="back-link" href="#research/compatibility">← 返回机型兼容库</a><h2>${esc(bilingualName(m.name, m.zh))}</h2><p>${esc(m.brand)} · ${esc(machineTypeName(m.machineType))}${m.system ? ' · ' + esc(research.systems[m.system]) : ''}</p>${officialImage(m.image)}<dl><dt>原厂耗材／系统资料</dt><dd>${esc(m.factory)}</dd><dt>边界与排除项</dt><dd>${esc(m.boundary)}</dd><dt>用途与形态</dt><dd>${m.uses.map(u => esc(machineClassification.uses[u])).join(' · ')} · ${esc(machineClassification.forms[m.form])}${m.region ? '<br>地区／版本：' + esc(m.region) : ''}</dd><dt>配件与多用途条件</dt><dd>${esc(m.accessories || '围绕对应耗材系统，核对具体配件及版本。')}${m.multiInputNote ? '<br>' + esc(m.multiInputNote) : ''}</dd>${m.price ? '<dt>对应版本官网报价</dt><dd>' + m.price.amount.toFixed(2) + ' ' + esc(m.price.currency) + ' · ' + esc(m.price.pack) + '<br>报价读取 ' + m.price.observedOn + ' · ' + esc(m.price.basis) + '</dd>' : ''}<dt>你的产品还需核对什么</dt><dd>${esc(m.check)}</dd><dt>型号销量</dt><dd>全球总销量与逐国销量未取得可核对公开数据，不用集团收入或生产能力代替。</dd><dt>本站实测状态</dt><dd>未实测。没有据此证明第三方胶囊或配件兼容，也未授予第三方产品原厂认可。</dd></dl><p class="data-note">地区型号、机器代际及配件版本可能不同，完整型号与对应手册优先；资料核对 ${m.checkedOn || research.checkedOn}。</p>${researchRefs(m.refs)}<div class="download-row"><a class="pill" href="#research/watchlist">查看竞品声明 →</a><a class="pill" href="#research/lab">查看测试方案 →</a></div></article>`;
}
function companyLink(link) { return `<a href="${esc(link.url)}" target="_blank" rel="noopener noreferrer">${esc(link.title)} ↗</a>`; }
const companyCardCache = new WeakMap();
function companyCard(c) {
  let cached = companyCardCache.get(c);
  if (cached !== undefined) return cached;
  cached = `<article class="panel research-card company-card"><div class="card-top"><span class="tag">${c.scope === 'domestic' ? '国内' : '国外'} · ${esc(c.region)}</span><small>核对 ${c.checkedOn}</small></div>${c.image ? officialImage(c.image, true) : ''}<h2><a href="#research/company-${c.id}">${esc(companyName(c))}</a></h2><p>${esc(c.identity)}</p><p>${esc(c.business)}</p><div class="evidence-badges">${c.categories.map(key => `<span>${esc(companies.categories[key])}</span>`).join('')}</div><p class="data-note">${c.reports.some(r => r.type === 'financial') ? '已收录财务披露入口' : '公开财报入口暂未收录'}${c.reports.some(r => r.type !== 'financial') ? ' · 另有经营／可持续资料' : ''}</p><a class="text-link" href="#research/company-${c.id}">查看企业、报告与已收录动态 →</a></article>`;
  companyCardCache.set(c, cached);
  return cached;
}
function companyDirectory() {
  const rows = companies.entries.filter(c => (researchState.companyScope === 'all' || c.scope === researchState.companyScope) && (researchState.companyCategory === 'all' || c.categories.includes(researchState.companyCategory)) && match(c));
  return `<p class="scope-note">${esc(companies.method)}</p><div class="research-toolbar"><label>企业归属<select id="company-scope">${commerceOptions({ all: '全部归属', domestic: '国内', foreign: '国外' }, researchState.companyScope)}</select></label><label>业务类别<select id="company-category">${commerceOptions({ all: '全部业务', ...companies.categories }, researchState.companyCategory)}</select></label><span role="status">筛选结果 ${rows.length} / ${companies.entries.length} 份档案</span></div><p class="data-note">使用顶部搜索框查中文、英文或代表品牌。核对日期 ${companies.checkedOn}；财务报告、经营数据和可持续报告分别列示。${esc(companies.updatePolicy)}</p><div class="research-card-grid company-grid">${rows.map(companyCard).join('') || empty()}</div>`;
}
function companyNews(company) {
  if (companyNewsCacheVersion !== newsVersion) {
    companyNewsCache.clear();
    companyNewsCacheVersion = newsVersion;
  }
  const hit = companyNewsCache.get(company.id);
  if (hit !== undefined) return hit;
  const matcher = companyMatchers.get(company.id);
  const out = [];
  if (matcher && (matcher.cjkTerms.length || matcher.latinRe)) {
    const { cjkTerms, latinRe } = matcher;
    for (let i = 0; i < news.length; i++) {
      const n = news[i];
      const text = n._normTitle || (n._normTitle = ((n.title || '') + ' ' + (n.originalTitle || '')).normalize('NFKC').toLowerCase());
      let matched = false;
      for (let j = 0; j < cjkTerms.length; j++) {
        if (text.includes(cjkTerms[j])) { matched = true; break; }
      }
      if (!matched && latinRe && latinRe.test(text)) matched = true;
      if (matched) out.push(n);
    }
  }
  // news[] is already sorted by date desc; preserve exact ordering
  companyNewsCache.set(company.id, out);
  return out;
}
function renderCompany(id) {
  const c = companyById.get(id);
  if (!c) { page.innerHTML = researchHeader('companies') + empty('未找到这个企业档案'); return; }
  const related = companyNews(c);
  document.title = companyName(c) + ' · 企业与财报 · 咖啡产业观察';
  page.innerHTML = researchHeader('companies') + `<article class="document company-detail"><a class="back-link" href="#research/companies">← 返回企业与财报</a><p class="eyebrow">${c.scope === 'domestic' ? '国内' : '国外'} · ${esc(c.region)} · 核对 ${c.checkedOn}</p><h2>${esc(companyName(c))}</h2>${c.nameNote ? `<p class="data-note">${esc(c.nameNote)}</p>` : ''}${c.image ? officialImage(c.image) : ''}<div class="evidence-badges">${c.categories.map(key => `<span>${esc(companies.categories[key])}</span>`).join('')}</div><dl><dt>企业／品牌身份</dt><dd>${esc(c.identity)}</dd><dt>主要业务与产品</dt><dd>${esc(c.business)}</dd><dt>集团关系与代表品牌</dt><dd>${c.relationship ? `<p>${esc(c.relationship)}</p>` : ''}${c.brands.length ? `<ul>${c.brands.map(name => `<li>${esc(name)}</li>`).join('')}</ul>` : esc('控股股东与品牌组合未单独收录，不推定母公司关系。')}</dd><dt>地区与生产地</dt><dd>${esc(c.region)}为本档案的企业／品牌归属或起源地区；生产地未逐产品核实，应按具体产品和型号查询。</dd><dt>官方网站</dt><dd>${c.website ? companyLink({ url: c.website, title: c.en + ' 官网' }) : '独立官网暂未核实；下方提供可追溯的政府网站资料，不以第三方商店冒充官网。'}</dd><dt>官方新闻／投资者公告</dt><dd>${c.announcements ? companyLink(c.announcements) : '独立官方新闻或投资者入口暂未核实。'}</dd></dl><h3>报告与披露入口</h3>${c.reports.some(r => r.type === 'financial') ? '' : '<p class="data-note">公开财报入口暂未收录</p>'}<div class="company-reports">${c.reports.map(r => `<section class="panel"><span class="tag">${esc(companies.reportTypes[r.type])}</span><h4>${companyLink(r)}</h4><p>${r.fiscalYear ? '实际财年：' + esc(r.fiscalYear) : '目录入口：尚未逐份核验报告年份，进入后按实际报告期间选择。'}</p></section>`).join('')}</div><p class="data-note">上述资料是原站入口，本站未自动解析财务数字。集团营收、咖啡业务收入和胶囊销售额不可直接互换；报告目录不代表最新版本。</p>${companyEvidence(c)}<h3>核对依据与原始来源</h3><div class="source-links">${c.sources.map(s => `<div>${companyLink(s)} <small>${esc(s.kind)}</small></div>`).join('')}</div>${c.linkNote ? `<p class="data-note">链接核对说明：${esc(c.linkNote)}</p>` : ''}<h3>本站已收录的相关动态 · ${related.length} 条标题匹配</h3><p class="data-note">仅复用现有资讯中含企业／品牌名称的标题，保留报道日期和原文；不将企业目录当作新采集的新闻。并购前后的历史报道保留原发布日期。</p>${related.length ? related.slice(0, 6).map(n => newsCard(n, true)).join('') : empty('当前资讯快照暂无匹配动态', '此处不补写示例新闻，可使用上方官方公告入口。')}<p class="data-note">${esc(companies.updatePolicy)}</p></article>`;
}
const amazonDomains = { US: 'amazon.com', DE: 'amazon.de', FR: 'amazon.fr', IT: 'amazon.it', ES: 'amazon.es', NL: 'amazon.nl', GB: 'amazon.co.uk' };
const watchlistQueries = { 'sealpod-starter': 'Sealpod Nespresso Original reusable capsule', 'sealpod-lids': 'Sealpod aluminum lids 100', bluecup: 'Bluecup reusable capsules', 'mycap-kit': 'MyCap Vertuo silicone caps filters 3 pack', 'mycap-foils': 'MyCap Vertuo foils 100', 'mycap-tassimo': 'MyCap Tassimo reusable disc', 'mycap-funnel': 'MyCap Vertuo capsule holder funnel', 'my-k-cup': 'Keurig My K-Cup Universal reusable filter' };
function productCard(p) {
  const tracked = researchState.tracked.includes(p.id), domain = amazonDomains[researchState.market] || 'amazon.com';
  const q = encodeURIComponent(watchlistQueries[p.id] || p.en);
  return `<article class="panel research-card"><div class="card-top"><span class="tag">${esc(p.type)}</span><button class="text-link" data-research-track="${p.id}" aria-pressed="${tracked}">${tracked ? '★ 已观察' : '☆ 加入观察'}</button></div>${officialImage(p.image, true)}<h2>${esc(bilingualName(p.en, p.zh))}</h2><small>${esc(p.brand)} · ${esc(research.systems[p.system])}</small><p>${esc(p.claim)}</p><p class="research-boundary"><b>待核验</b> ${esc(p.gap)}</p><p><b>观察重点</b> ${esc(p.focus)}</p><p class="research-price">${p.price ? `${p.price.amount.toFixed(2)} ${esc(p.price.currency)}<small>${esc(p.price.pack)} · 观察 ${p.price.observedOn}<br>${esc(p.price.basis)}</small>` : '暂无可比报价<small>需锁定同一变体、币种及税运费口径</small>'}</p>${researchRefs(p.refs)}<a class="text-link" href="https://www.${domain}/s?k=${q}" target="_blank" rel="noopener noreferrer">到${esc(window.COFFEE_CONTENT.commerce.countries[researchState.market] || researchState.market)}亚马逊寻找同款／候选 →</a><p class="data-note">这是检索入口，尚未确认 ASIN、相同变体及目标国家销量。</p></article>`;
}
function observationForm() { const today = localDate(new Date()); return `<section class="panel research-record"><h2>记录一次当地竞品价格</h2><p class="data-note">记录你实际看到的同一变体与包装，来源链接必须填写；记录为人工输入，不会自动变成销量或成交额。</p><form id="research-observation" class="commerce-form"><label>竞品<select name="product">${research.products.map(p => `<option value="${p.id}">${esc(p.name)}</option>`).join('')}</select></label><label>市场<select name="market">${commerceOptions(countrySelectMap, researchState.market)}</select></label><label>观察日期<input name="date" type="date" value="${today}" max="${today}" required></label><label>币种<input name="currency" value="${researchState.market === 'US' ? 'USD' : researchState.market === 'GB' ? 'GBP' : 'EUR'}" pattern="[A-Z]{3}" maxlength="3" required></label><label>整套／整包标价<input name="price" type="number" min="0" max="1000000000" step="0.01" required></label><label>具体变体与包装<input name="variant" maxlength="200" placeholder="例如：某 ASIN，2 颗＋100 张盖膜" required></label><label class="commerce-keyword">原始商品／证据链接<input name="source" type="url" maxlength="2000" placeholder="https://…" required></label><button class="primary" type="submit">保存人工价格记录</button></form></section>`; }
function observationHistory() {
  const rows = researchState.observations.filter(r => r.market === researchState.market);
  const groups = new Map();
  for (const row of rows) {
    const key = [row.product, row.variant, row.currency].join('|');
    let list = groups.get(key);
    if (!list) { list = []; groups.set(key, list); }
    list.push(row);
  }
  const trends = [...groups.values()].map(list => {
    list.sort((a, b) => a.date.localeCompare(b.date));
    const first = list[0], last = list.at(-1), name = productById.get(last.product)?.name || last.product;
    return [name, last.variant, `${last.price.toFixed(2)} ${last.currency}`, last.date, list.length > 1 ? `${(last.price - first.price).toFixed(2)} ${last.currency}（${first.date} → ${last.date}）` : '只有一次记录，暂无变化依据'];
  });
  return `<div class="section-head"><div><h2>本浏览器的价格观察</h2><p>${rows.length} 条当前市场记录。差额仅比较同商品、同包装、同市场和同币种的最早与最新人工记录。</p></div></div>${trends.length ? table(['产品', '变体／包装', '最近标价', '观察日期', '记录间差额'], trends, '人工价格观察') : empty('还没有本地价格记录', '上面的品牌报价是研究样本，不自动归为某个国家的交易记录。')}${rows.length ? `<div class="research-evidence-links">${rows.map(row => `<a href="${esc(row.source)}" target="_blank" rel="noopener noreferrer">${esc(row.date)} · ${esc(productById.get(row.product)?.name || row.product)} · ${esc(row.variant)} · 原始证据 ↗</a>`).join('')}</div>` : ''}`;
}
function downloadResearch(name, text, type = 'text/plain;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
document.addEventListener('click', event => {
  const b = event.target.closest('button'); if (!b) return;
  if (b.dataset.researchTrack) { const id = b.dataset.researchTrack; researchState.tracked = researchState.tracked.includes(id) ? researchState.tracked.filter(x => x !== id) : [...researchState.tracked, id]; researchState.message = persistResearch() ? '观察清单已保存到当前浏览器。' : '已更新本次观察清单；浏览器未允许持久保存。'; renderResearch('watchlist'); }
  if (b.hasAttribute('data-research-export')) downloadResearch('coffee-watchlist.json', JSON.stringify({ version: 1, tracked: researchState.tracked, observations: researchState.observations }, null, 2), 'application/json');
  if (b.hasAttribute('data-research-lab')) downloadResearch('coffee-capsule-lab.csv', '\uFEFF日期,测试人员,机器完整型号,胶囊产品与版本,豆粉批次,研磨设置,装粉质量g,出液质量g,出液时间秒,漏水位置,闭合与识别,清洗方式,循环次数,原厂对照结果,备注\r\n', 'text/csv;charset=utf-8');
  if (b.hasAttribute('data-research-brief')) { const brief = research.briefs.at(-1); if (!brief) return; downloadResearch(`coffee-brief-${brief.from}.md`, `# ${brief.title}\n\n${brief.from}—${brief.to}，发布 ${brief.issuedOn}\n\n${brief.basis}\n\n` + brief.stories.map(s => `## ${s.title}\n\n资料期间：${s.period}\n\n事实：${s.fact}\n\n本站解读：${s.analysis}\n\n建议动作：${s.action}\n\n待核验：${s.unknown}\n\n` + s.refs.map(id => research.sources[id] ? `- [${research.sources[id].name}](${research.sources[id].url})` : '').filter(Boolean).join('\n')).join('\n\n')); }
});
document.addEventListener('submit', event => {
  if (event.target.id === 'research-notebook') {
    event.preventDefault(); const form = new FormData(event.target), kind = String(form.get('kind')), row = { id: createRecordId(), kind, fields: {} };
    for (const key of ['date', 'item', 'machine', 'market', 'evidenceType', 'evidence', 'source', 'summary']) row[key] = String(form.get(key) || '').trim();
    for (const [key] of notebookFields[kind] || []) row.fields[key] = String(form.get('detail-' + key) || '').trim();
    if (notebookRows.length >= 300) notebookMessage = '未保存：最多 300 条，请先导出存档。';
    else if (!validNotebook(row)) notebookMessage = '未保存：请核对真实日期、市场、机器型号、证据与数字；外部声明必须有 HTTPS 原始链接，问题件数不能超过总样本。';
    else { notebookRows.push(row); notebookMessage = persistNotebook() ? '经营记录已保存到当前浏览器；不会自动发布到网站。' : '已保留在当前页面，请立即导出；浏览器未允许持久保存。'; }
    renderResearch('records'); return;
  }
  if (event.target.id !== 'research-observation') return; event.preventDefault(); const form = new FormData(event.target); const row = Object.fromEntries(['product', 'market', 'date', 'currency', 'variant', 'source'].map(key => [key, String(form.get(key) || '').trim()])); row.price = Number(form.get('price'));
  if (!validObservation(row)) { researchState.message = '未保存：请核对日期、价格、币种、具体包装和无凭据的 HTTPS 证据链接。'; }
  else { const index = researchState.observations.findIndex(r => observationKey(r) === observationKey(row)); if (index < 0 && researchState.observations.length >= 500) { researchState.message = '当前最多保存 500 条，请先导出存档。'; } else { if (index >= 0) researchState.observations[index] = row; else researchState.observations.push(row); researchState.market = row.market; researchState.message = persistResearch() ? '人工价格记录已保存；同日同规格记录会更新，不重复累加。' : '记录已保留在当前页面，但浏览器未允许持久保存。'; } }
  renderResearch('watchlist');
});
document.addEventListener('change', async event => {
  if (event.target.id === 'notebook-kind') { notebookKind = event.target.value; renderResearch('records'); }
  if (event.target.id === 'notebook-import') {
    const file = event.target.files[0]; if (!file) return;
    try { if (file.size > 1024 * 1024) throw Error('文件不能超过 1 MB'); const data = JSON.parse(await file.text()); if (data.version !== 1 || !Array.isArray(data.records) || data.records.length > 300 || !data.records.every(validNotebook)) throw Error('记录格式、日期或证据无效'); const merged = new Map(notebookRows.map(row => [row.id, row])); for (const row of data.records) merged.set(row.id, cleanNotebook(row)); if (merged.size > 300) throw Error('合并后超过 300 条'); notebookRows = [...merged.values()]; notebookMessage = persistNotebook() ? '已合并导入经营记录到当前浏览器；没有上传服务器。' : '已导入到当前页面，请立即导出备份。'; }
    catch (error) { notebookMessage = '导入未生效：' + error.message; }
    renderResearch('records'); return;
  }
  if (event.target.id === 'company-scope') { researchState.companyScope = event.target.value; renderResearch('companies'); }
  if (event.target.id === 'company-category') { researchState.companyCategory = event.target.value; renderResearch('companies'); }
  const machineFilters = { 'machine-type': 'machineType', 'machine-brand': 'machineBrand', 'machine-use': 'machineUse', 'machine-form': 'machineForm', 'machine-input': 'machineInput' };
  if (machineFilters[event.target.id]) { researchState[machineFilters[event.target.id]] = event.target.value; if (event.target.id === 'machine-type') { researchState.system = 'all'; researchState.machineBrand = 'all'; } renderResearch(state.detail || 'compatibility'); return; }
  if (event.target.id === 'research-system') { researchState.system = event.target.value; renderResearch(state.detail || 'compatibility'); }
  if (event.target.id === 'research-market') { researchState.market = event.target.value; renderResearch('watchlist'); }
  if (event.target.id === 'research-import') {
    const file = event.target.files[0]; if (!file) return;
    try { if (file.size > 1024 * 1024) throw Error('文件不能超过 1 MB'); const data = JSON.parse(await file.text()); if (data.version !== 1 || !Array.isArray(data.tracked) || data.tracked.length > research.products.length || !data.tracked.every(id => productById.has(id)) || !Array.isArray(data.observations) || data.observations.length > 500 || !data.observations.every(validObservation)) throw Error('观察清单格式或证据字段无效'); const merged = new Map(researchState.observations.map(row => [observationKey(row), row])); for (const row of data.observations) merged.set(observationKey(row), Object.fromEntries(['product', 'market', 'date', 'price', 'currency', 'variant', 'source'].map(k => [k, row[k]]))); if (merged.size > 500) throw Error('合并后超过 500 条'); researchState.observations = [...merged.values()]; researchState.tracked = [...new Set([...researchState.tracked, ...data.tracked])]; researchState.message = persistResearch() ? '已合并导入到当前浏览器；没有上传到服务器。' : '已合并到当前页面；浏览器未允许持久保存。'; }
    catch (error) { researchState.message = '导入未生效：' + error.message; }
    if (state.view === 'research') renderResearch('watchlist');
  }
});
document.addEventListener('click', event => {
  const b = event.target.closest('button'); if (!b) return;
  if (b.hasAttribute('data-machine-reset')) { resetMachineFilters(); renderResearch(state.detail || 'compatibility'); }
  if (b.dataset.machineSystem) { const system = systemProfileById.get(b.dataset.machineSystem); if (!system) return; resetMachineFilters(system.category); researchState.system = system.id; renderResearch(state.detail || 'compatibility'); document.querySelector('.machine-browser')?.scrollIntoView({ block: 'start' }); }
  if (b.dataset.policyScroll) document.getElementById(b.dataset.policyScroll)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  if (b.hasAttribute('data-notebook-export')) downloadResearch('coffee-operating-records.json', JSON.stringify({ version: 1, records: notebookRows }, null, 2), 'application/json');
  if (b.hasAttribute('data-notebook-csv')) { const cell = value => '"' + String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"'; const rows = [['日期', '记录类型', '产品与版本', '机型', '国家', '证据类别', '证据定位', '链接', '观察结论', '详细字段'], ...notebookRows.map(r => [r.date, notebookKinds[r.kind], r.item, r.machine, r.market, notebookEvidence[r.evidenceType], r.evidence, r.source, r.summary, notebookFields[r.kind].filter(([key]) => r.fields[key]).map(([key, label]) => label + ': ' + r.fields[key]).join('；')])]; downloadResearch('coffee-operating-records.csv', '\uFEFF' + rows.map(row => row.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8'); }
  if (b.dataset.notebookDelete) { notebookRows = notebookRows.filter(r => r.id !== b.dataset.notebookDelete); notebookMessage = persistNotebook() ? '已删除这条本地记录。' : '当前页面已删除，但未能更新浏览器存储。'; renderResearch('records'); }
});
