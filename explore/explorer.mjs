import { COLLECTION_SIZE, allocateClaims, formatUnits, rankWizards } from './rarity.mjs';

const byId = id => document.getElementById(id);
const lookup = byId('lookup-form');
const search = byId('search');
const category = byId('category');
const trait = byId('trait');
const searchStatus = byId('search-status');
const gallery = byId('gallery');
const pagination = byId('pagination');
const previous = byId('previous');
const next = byId('next');
const dialog = byId('wizard');
const copyStatus = byId('copy-status');
const number = new Intl.NumberFormat('en-US');
const score = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 4 });
const pageSize = 24;
const sigils = {
  Hat: '♛', Eyes: '◉', Robe: '❖', Magic: '✦', Beard: '≋', Accessory: '⚿',
  Mustache: '❧', Charm: '✧', Body: '◈', Background: '☾'
};

let collection;
let recordSource;
let selectedWizard;
let traitsByCategory;
let page = 0;
let allocationPlan = null;
let allocations = new Map();

function append(parent, tag, text, className) {
  const element = document.createElement(tag);
  if (text !== undefined) element.textContent = text;
  if (className) element.className = className;
  parent.append(element);
  return element;
}

function amountFor(wizard) {
  const amount = allocations.get(wizard.id);
  if (amount === undefined) return null;
  return formatUnits(amount, allocationPlan.decimals) + ' ' + (allocationPlan.symbol || '$WIZ');
}

function currentView() {
  const view = location.hash.slice(1) || location.pathname.split('/').filter(Boolean).at(-1);
  if (view === 'allocation' || view === 'holder') return 'my-wizards';
  return ['gallery', 'my-wizards', 'tokenomics'].includes(view) ? view : 'gallery';
}

function renderView() {
  const view = currentView();
  for (const panel of document.querySelectorAll('[data-panel]')) panel.hidden = panel.dataset.panel !== view;
  for (const link of document.querySelectorAll('[data-view]')) {
    if (link.dataset.view === view) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  if (dialog.open) dialog.close();
  document.title = (view === 'my-wizards' ? 'My Wizards' : view === 'tokenomics' ? '$WIZ Tokenomics' : 'Wizard Gallery') + ' · SecretWiz Grimoire';
}
function navigate(view, replace = false) {
  const path = '/grimoire/' + (view === 'gallery' ? '' : view + '/');
  history[replace ? 'replaceState' : 'pushState']({}, '', path + location.search);
  renderView();
}
window.addEventListener('popstate', renderView);
window.addEventListener('hashchange', () => navigate(currentView(), true));
if (location.hash) navigate(currentView(), true);
document.addEventListener('click', event => {
  const link = event.target.closest('a');
  if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
  const url = new URL(link.href);
  if (url.origin !== location.origin) return;
  const match = /^\/grimoire\/(my-wizards\/|tokenomics\/)?$/.exec(url.pathname);
  if (!match) return;
  event.preventDefault();
  navigate(match[1] ? match[1].slice(0, -1) : 'gallery');
});
renderView();

function wizardURL(wizard) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('wizard', wizard.id);
  return url;
}

function showWizard(wizard, owned = false) {
  selectedWizard = wizard;
  selectRecordTab('traits');
  byId('record-contract').textContent = wizard.contractId;
  byId('record-number').textContent = '#' + wizard.id;
  byId('record-date').textContent = 'Collection mapping checked ' + recordSource.verifiedAt;
  byId('contract-copy-status').textContent = '';
  const allocation = byId('wizard-allocation');
  allocation.hidden = !owned;
  allocation.textContent = owned ? '$WIZ allocation · ' + amountFor(wizard) : '';
  copyStatus.textContent = '';

  const portrait = byId('wizard-image');
  portrait.src = wizard.image;
  portrait.alt = 'Pixel-art portrait of ' + wizard.name;
  byId('wizard-name').textContent = wizard.name;
  byId('wizard-rank').textContent = 'Rank #' + number.format(wizard.rank) + ' of ' + number.format(COLLECTION_SIZE);
  byId('wizard-score').textContent = score.format(wizard.score);
  byId('wizard-contract').textContent = wizard.contractId ?? 'RGB contract ID pending';

  const traits = byId('wizard-traits');
  traits.replaceChildren();
  for (const item of wizard.traits) {
    const entry = append(traits, 'div', undefined, 'trait-card');
    entry.dataset.category = item.category;
    const label = append(entry, 'dt');
    append(label, 'span', item.category, 'trait-category');
    append(label, 'strong', item.value);
    const details = append(entry, 'dd');
    const emblem = append(details, 'span', sigils[item.category] || '✦', 'trait-emblem');
    emblem.setAttribute('aria-hidden', 'true');
    const frequency = append(details, 'span', undefined, 'trait-frequency');
    append(frequency, 'strong', percent.format(item.count / COLLECTION_SIZE));
    append(frequency, 'small', number.format(item.count) + ' wizards');
    append(details, 'span', '+' + score.format(COLLECTION_SIZE / item.count) + ' pts', 'trait-points');
  }

  dialog.showModal();
  dialog.scrollTop = 0;
}

function matchingWizards() {
  const query = search.value.trim();
  const id = /^(?:secretwiz\s*)?#?\s*(\d+)$/i.exec(query);
  const lowered = query.toLowerCase();
  return collection.filter(wizard => {
    const nameMatches = id ? wizard.id === Number(id[1]) :
      wizard.contractId === query || wizard.name.toLowerCase().includes(lowered);
    return nameMatches && (!trait.value || wizard.traits.some(item =>
      item.category === category.value && item.value === trait.value));
  });
}

function renderGallery() {
  const matches = matchingWizards();
  const start = page * pageSize;
  const pages = Math.ceil(matches.length / pageSize);
  searchStatus.textContent = matches.length
    ? number.format(start + 1) + '–' + number.format(Math.min(start + pageSize, matches.length)) +
      ' of ' + number.format(matches.length) + ' wizards'
    : 'No wizards match. Try a different number or trait.';
  gallery.hidden = !matches.length;
  pagination.hidden = pages < 2;
  previous.disabled = page === 0;
  next.disabled = page + 1 >= pages;
  byId('page-number').textContent = 'Page ' + (page + 1) + ' of ' + pages;
  gallery.replaceChildren();
  for (const wizard of matches.slice(start, start + pageSize)) {
    const card = append(append(gallery, 'li'), 'button', undefined, 'wizard-card');
    card.type = 'button';
    card.setAttribute('aria-haspopup', 'dialog');
    const face = append(card, 'span', undefined, 'card-portrait');
    const image = append(face, 'img');
    image.src = wizard.image;
    image.alt = '';
    image.loading = 'lazy';
    image.width = image.height = 256;
    append(face, 'span', 'Rank #' + number.format(wizard.rank), 'gallery-rank');
    const inscription = append(card, 'span', undefined, 'card-inscription');
    append(inscription, 'strong', wizard.name);
    append(inscription, 'span', score.format(wizard.score) + ' rarity pts', 'card-score');
    const featured = wizard.traits.find(item => item.category === category.value && item.value === trait.value) || wizard.traits[0];
    const rarity = append(inscription, 'span', undefined, 'card-rarity');
    rarity.dataset.category = featured.category;
    append(rarity, 'span', featured.value);
    append(rarity, 'strong', percent.format(featured.count / COLLECTION_SIZE));
    append(inscription, 'span', 'View traits & ranking →', 'card-open');
    card.addEventListener('click', () => showWizard(wizard));
  }
}

function resetPage() {
  page = 0;
  renderGallery();
}

function changePage(delta) {
  page += delta;
  renderGallery();
  gallery.querySelector('button').focus();
}

async function initialize() {
  const response = await fetch('./collection.json');
  if (!response.ok) throw new Error('Could not fetch the wizard collection.');
  const release = await response.json();
  recordSource = release.source;
  if (release.items?.length !== COLLECTION_SIZE) throw new Error('Rarity requires the complete collection.');
  collection = rankWizards(release.items).map(wizard => ({
    ...wizard,
    traits: wizard.traits.sort((a, b) => a.count - b.count || a.category.localeCompare(b.category))
  }));

  traitsByCategory = new Map();
  for (const wizard of collection) {
    for (const item of wizard.traits) {
      if (!traitsByCategory.has(item.category)) traitsByCategory.set(item.category, new Map());
      traitsByCategory.get(item.category).set(item.value, item.count);
    }
  }
  for (const label of [...traitsByCategory.keys()].sort()) category.add(new Option(label, label));
  search.disabled = category.disabled = false;
  allocationPlan = { snapshot: 'Holder rank allocation', pool: '18900000', decimals: 0, symbol: '$WIZ', eligibleIds: collection.map(wizard => wizard.id) };
  allocations = allocateClaims(collection, allocationPlan);
  renderGallery();

  const sharedId = new URLSearchParams(location.search).get('wizard');
  if (sharedId && /^\d+$/.test(sharedId)) {
    const wizard = collection.find(item => item.id === Number(sharedId));
    if (wizard) showWizard(wizard);
  }

  search.addEventListener('input', resetPage);
  category.addEventListener('change', () => {
    trait.replaceChildren(new Option('All values', ''));
    trait.disabled = !category.value;
    if (category.value) {
      const values = [...traitsByCategory.get(category.value)].sort((a, b) => a[1] - b[1] || a[0].localeCompare(b[0]));
      for (const [value, count] of values) trait.add(new Option(value + ' · ' + percent.format(count / COLLECTION_SIZE), value));
    }
    resetPage();
  });
  trait.addEventListener('change', resetPage);
  lookup.addEventListener('submit', event => {
    event.preventDefault();
    const matches = matchingWizards();
    if (matches.length === 1) showWizard(matches[0]);
  });
  previous.addEventListener('click', () => changePage(-1));
  next.addEventListener('click', () => changePage(1));
  byId('copy-wizard-link').addEventListener('click', async () => {
    const link = wizardURL(selectedWizard).href;
    try {
      await navigator.clipboard.writeText(link);
      copyStatus.textContent = 'Wizard link copied.';
    } catch {
      copyStatus.textContent = link;
    }
  });


}

const archiveReady = initialize().catch(error => {
  console.error(error);
  searchStatus.textContent = 'The collection could not be loaded. Reload the page to try again.';
});

const headerWallet = byId('masked-header');
const headerStatus = byId('header-wallet-status');
let version = 0;
let subscribedWallet;
function status(message) {
  headerStatus.hidden = !message;
  headerStatus.textContent = message;
}
let holderAddress = '';
let scan = 0;
async function loadHoldings(address) {
  const request = ++scan;
  const info = byId('holder-info');
  const list = byId('holder-list');
  list.replaceChildren();
  if (dialog.open) dialog.close();
  byId('holder-allocation').textContent = address ? 'Calculating your allocation…' : 'Connect your wallet to see your allocation.';
  if (!address) {
    info.textContent = 'Connect to see your wizards, rarity scores and ranks.';
    return;
  }
  info.textContent = 'Reading RGB holdings from MASKED…';
  try {
    const wallet = window.masked;
    if ((await wallet.getChain()).enum !== 'BITCOIN_MAINNET') {
      if (request === scan) {
        info.textContent = 'Switch MASKED to Bitcoin Mainnet, then refresh your NFTs.';
        byId('holder-allocation').textContent = 'Allocation available on Mainnet.';
      }
      return;
    }
    const assets = await wallet.rgb.getAssets();
    await archiveReady;
    if (request !== scan) return;
    const accounts = await wallet.getAccounts();
    const chain = await wallet.getChain();
    if (request !== scan) return;
    if (accounts?.[0] !== address || chain.enum !== 'BITCOIN_MAINNET') {
      byId('holder-allocation').textContent = 'Refresh your wallet to see its allocation.';
      info.textContent = 'Your wallet account or network changed. Reconnect or refresh your NFTs.';
      return;
    }
    if (!Array.isArray(assets) || !collection) throw Error();
    const mapped = collection.filter(w => w.contractId);
    if (!mapped.length) {
      info.textContent = 'The verified SecretWiz collection is temporarily unavailable.';
      byId('holder-allocation').textContent = 'Allocation unavailable. Please try again.';
      return;
    }
    const ids = new Set(assets.filter(a => a?.nft === true).map(a => a.assetId));
    const owned = mapped.filter(w => ids.has(w.contractId));
    info.textContent = owned.length + ' matching wizards in your wallet.';
    for (const w of owned) {
      const row = append(list, 'li');
      const button = append(row, 'button', undefined, 'wizard-card');
      button.type = 'button';
      button.setAttribute('aria-haspopup', 'dialog');
      const portrait = append(button, 'span', undefined, 'card-portrait');
      const image = append(portrait, 'img');
      image.src = w.image;
      image.alt = '';
      image.loading = 'lazy';
      image.width = image.height = 256;
      append(portrait, 'span', 'Rank #' + number.format(w.rank), 'gallery-rank');
      const details = append(button, 'span', undefined, 'card-inscription');
      append(details, 'strong', w.name);
      append(details, 'span', score.format(w.score) + ' rarity pts', 'card-score');
      append(details, 'span', amountFor(w), 'card-allocation');
      button.onclick = () => showWizard(w, true);
    }
    if (allocationPlan) {
      const total = owned.reduce((sum,w) => sum + (allocations.get(w.id) ?? 0n), 0n);
      byId('holder-allocation').textContent = formatUnits(total, allocationPlan.decimals) + ' $WIZ';
    }
  } catch {
    if (request === scan) {
      info.textContent = 'RGB holdings unavailable. Select Refresh my NFTs to try again in MASKED.';
      byId('holder-allocation').textContent = 'Allocation unavailable. Please try again.';
    }
  }
}
function showAccounts(accounts) {
  const address = Array.isArray(accounts) && typeof accounts[0] === 'string' && accounts[0].trim();
  byId('holder-connect').textContent = address ? 'Refresh my NFTs' : 'Connect MASKED wallet';
  if (holderAddress !== (address || '')) {
    holderAddress = address || '';
    void loadHoldings(holderAddress);
  }
  const label = address ? 'Connected · ' + address.slice(0, 8) + '…' + address.slice(-6) : 'Connect MASKED wallet';
  headerWallet.textContent = label;
  status(address ? label : '');
}
function chainChanged() {
  void loadHoldings(holderAddress);
}
function accountChanged(accounts) {
  version++;
  showAccounts(accounts);
}
async function syncWallet(prompt) {
  const wallet = window.masked;
  if (!wallet?.requestAccounts) {
    if (prompt) status('Open the Grimoire in Chrome with MASKED enabled.');
    return;
  }
  if (wallet !== subscribedWallet) {
    subscribedWallet?.removeListener?.('accountsChanged', accountChanged);
    subscribedWallet?.removeListener?.('chainChanged', chainChanged);
    wallet.on?.('accountsChanged', accountChanged);
    wallet.on?.('chainChanged', chainChanged);
    subscribedWallet = wallet;
  }
  const attempt = ++version;
  if (prompt) {
    headerWallet.disabled = byId('holder-connect').disabled = true;
    status('Waiting for MASKED approval…');
  }
  try {
    const accounts = prompt ? await wallet.requestAccounts() : await wallet.getAccounts?.();
    if (attempt === version && Array.isArray(accounts)) showAccounts(accounts);
  } catch {
    if (prompt && attempt === version) status('Connection was not completed. You can try again.');
  } finally {
    if (prompt) headerWallet.disabled = byId('holder-connect').disabled = false;
  }
}
headerWallet.addEventListener('click', () => {
  navigate('my-wizards');
  void syncWallet(true);
});
function restoreWallet() {
  if (!headerWallet.disabled) void syncWallet(false);
}
byId('holder-connect').onclick = () => holderAddress ? loadHoldings(holderAddress) : syncWallet(true);
// Wallet access starts only with an explicit Connect click.
window.addEventListener('focus', () => { if (holderAddress) restoreWallet(); });


let marketLoading = false;
async function refreshMarket() {
  if (marketLoading) return;
  marketLoading = true;
  const button = byId('market-refresh');
  button.disabled = true;
  byId('market-status').textContent = 'Reading MASKED marketplace…';
  try {
    const response = await fetch('/.netlify/functions/market-stats', { signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error('Unavailable');
    const data = await response.json();
    if (!Number.isSafeInteger(data.volumeSats) || !Number.isSafeInteger(data.estimatedRoyaltySats) || data.royaltyBps !== 500 || !Number.isFinite(Date.parse(data.updatedAt))) throw new Error('Invalid data');
    byId('market-volume').textContent = number.format(data.volumeSats) + ' sats';
    byId('market-sales').textContent = number.format(data.sales) + ' recorded secondary sales';
    byId('market-royalties').textContent = '≈ ' + number.format(data.estimatedRoyaltySats) + ' sats';
    byId('market-status').textContent = 'Updated ' + new Intl.DateTimeFormat('en-GB', { dateStyle:'medium',timeStyle:'short',timeZone:'UTC' }).format(new Date(data.updatedAt)) + ' UTC';
  } catch {
    byId('market-status').textContent = 'Live data unavailable. Any displayed figures are from the previous refresh. Please try again.';
    if (byId('market-volume').textContent === '—') byId('market-sales').textContent = 'Awaiting marketplace data';
  } finally { marketLoading = false; button.disabled = false; }
}
byId('market-refresh').addEventListener('click', refreshMarket);
void refreshMarket();
setInterval(() => { if (!document.hidden && currentView() === 'tokenomics') void refreshMarket(); }, 60000);

function selectRecordTab(name) {
  for (const key of ['traits','record']) {
    const active = name === key;
    byId(key + '-tab').setAttribute('aria-selected', String(active));
    byId(key + '-tab').tabIndex = active ? 0 : -1;
    byId(key + '-panel').hidden = !active;
  }
}
for (const name of ['traits','record']) {
  byId(name + '-tab').addEventListener('click', () => selectRecordTab(name));
  byId(name + '-tab').addEventListener('keydown', event => {
    if (!['ArrowLeft','ArrowRight','Home','End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 'traits' : event.key === 'End' ? 'record' : name === 'traits' ? 'record' : 'traits';
    selectRecordTab(next); byId(next + '-tab').focus();
  });
}
byId('copy-contract').addEventListener('click', async () => {
  try { await navigator.clipboard.writeText(selectedWizard.contractId); byId('contract-copy-status').textContent = 'Copied'; }
  catch { byId('contract-copy-status').textContent = 'Select the ID above to copy it.'; }
});
byId('download-record').addEventListener('click', () => {
  const w = selectedWizard;
  const record = {name:w.name,number:w.id,collection:'SecretWiz',network:'Bitcoin mainnet',contractId:w.contractId,artwork:w.image,publicTraits:Object.fromEntries(w.traits.map(t => [t.category,t.value])),source:recordSource,verification:'MASKED collection-list match only; not independent RGB validation or ownership proof'};
  const url=URL.createObjectURL(new Blob([JSON.stringify(record,null,2)],{type:'application/json'}));
  const a=document.createElement('a');a.href=url;a.download='secretwiz-'+w.id+'-public-record.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
});
