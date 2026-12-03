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
const allocationWizard = byId('allocation-wizard');
const allocationResult = byId('allocation-result');
const claimEnvelope = byId('claim-envelope');
const envelopeStatus = byId('envelope-status');
const poolStatus = byId('pool-status');
const number = new Intl.NumberFormat('en-US');
const score = new Intl.NumberFormat('en-US', { maximumFractionDigits: 3 });
const percent = new Intl.NumberFormat('en-US', { style: 'percent', maximumFractionDigits: 4 });
const pageSize = 24;
const sigils = {
  Hat: '♛', Eyes: '◉', Robe: '❖', Magic: '✦', Beard: '≋', Accessory: '⚿',
  Mustache: '❧', Charm: '✧', Body: '◈', Background: '☾'
};

let collection;
let selectedWizard;
let traitsByCategory;
let page = 0;
let officialClaim = null;
let activeClaim = null;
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
  return formatUnits(amount, activeClaim.decimals) + ' ' + (activeClaim.symbol || '$WIZ');
}

function renderAllocation() {
  allocationWizard.textContent = selectedWizard
    ? selectedWizard.name + ' · Rarity rank #' + number.format(selectedWizard.rank)
    : 'Select a wizard in the gallery to see its estimate.';
  claimEnvelope.hidden = !selectedWizard;
  poolStatus.textContent = activeClaim && !officialClaim && !selectedWizard
    ? 'The full 21,000,000 $WIZ is allocated by rank across all 4,888 wizards.' : '';
  if (!selectedWizard) return;

  byId('envelope-wizard').textContent = selectedWizard.name;
  envelopeStatus.textContent = officialClaim ? 'Snapshot allocation' : activeClaim ? 'Rank-based allocation · Claims open later' : 'Claims pending';
  if (!activeClaim) {
    allocationResult.textContent = 'Pending official allocation';
    return;
  }
  const amount = amountFor(selectedWizard);
  allocationResult.textContent = amount ?? 'Ineligible in this snapshot';
}

function wizardURL(wizard) {
  const url = new URL(location.pathname, location.origin);
  url.searchParams.set('wizard', wizard.id);
  return url;
}

function showWizard(wizard) {
  selectedWizard = wizard;
  claimEnvelope.open = false;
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

  renderAllocation();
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
    if (activeClaim) append(inscription, 'span', amountFor(wizard) ?? 'Outside snapshot', 'card-score');
    const featured = wizard.traits.find(item => item.category === category.value && item.value === trait.value) || wizard.traits[0];
    const rarity = append(inscription, 'span', undefined, 'card-rarity');
    rarity.dataset.category = featured.category;
    append(rarity, 'span', featured.value);
    append(rarity, 'strong', percent.format(featured.count / COLLECTION_SIZE));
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
  if (!release.claim) {
    activeClaim = { snapshot: 'Rank allocation plan', pool: '21000000', decimals: 0, symbol: '$WIZ', eligibleIds: collection.map(w => w.id) };
    allocations = allocateClaims(collection, activeClaim);
  }
  if (release.claim) {
    try {
      if (!collection.every(wizard => wizard.contractId)) throw new Error('The collection contract mapping is incomplete.');
      allocations = allocateClaims(collection, release.claim);
      officialClaim = activeClaim = release.claim;
      byId('claim-status').textContent = 'Claims open later · Allocation snapshot ' + officialClaim.snapshot;
    } catch (error) {
      console.error(error);
      byId('claim-status').textContent = 'Official allocations are temporarily unavailable.';
    }
  }
  renderGallery();
  renderAllocation();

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
  byId('wizard-allocation-link').addEventListener('click', () => {
    claimEnvelope.open = true;
    dialog.close();
  });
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

const cookingMotion = byId('cooking-motion');
cookingMotion.hidden = false;
cookingMotion.addEventListener('click', () => {
  const paused = cookingMotion.closest('figure').toggleAttribute('data-paused');
  cookingMotion.textContent = paused ? 'Play animation' : 'Pause animation';
});

const archiveReady = initialize().catch(error => {
  console.error(error);
  searchStatus.textContent = 'The collection could not be loaded. Reload the page to try again.';
});

const connectMasked = byId('masked-connect');
const maskedStatus = byId('masked-status');
const headerWallet = byId('masked-header');
const headerStatus = byId('header-wallet-status');
let version = 0;
let subscribedWallet;
function status(message) {
  headerStatus.hidden = !message;
  headerStatus.textContent = maskedStatus.textContent = message;
}
let holderAddress = '';
let scan = 0;
async function loadHoldings(address) {
  const request = ++scan;
  const info = byId('holder-info');
  const list = byId('holder-list');
  list.replaceChildren();
  byId('holder-claim').textContent = address ? 'Calculating your allocation…' : 'Connect your wallet to see your allocation.';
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
        byId('holder-claim').textContent = 'Allocation available on Mainnet.';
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
      byId('holder-claim').textContent = 'Refresh your wallet to see its allocation.';
      info.textContent = 'Your wallet account or network changed. Reconnect or refresh your NFTs.';
      return;
    }
    if (!Array.isArray(assets) || !collection) throw Error();
    const mapped = collection.filter(w => w.contractId);
    if (!mapped.length) {
      info.textContent = 'The verified SecretWiz collection is temporarily unavailable.';
      byId('holder-claim').textContent = 'Allocation unavailable. Please try again.';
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
      button.onclick = () => showWizard(w);
    }
    if (activeClaim) {
      const total = owned.reduce((sum,w) => sum + (allocations.get(w.id) ?? 0n), 0n);
      byId('holder-claim').textContent = formatUnits(total, activeClaim.decimals) + ' $WIZ';
    }
  } catch {
    if (request === scan) {
      info.textContent = 'RGB holdings unavailable. Select Refresh my NFTs to try again in MASKED.';
      byId('holder-claim').textContent = 'Allocation unavailable. Please try again.';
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
  headerWallet.textContent = connectMasked.textContent = label;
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
    if (prompt) status('Open this Explorer in Chrome with MASKED enabled.');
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
    headerWallet.disabled = connectMasked.disabled = byId('holder-connect').disabled = true;
    status('Waiting for MASKED approval…');
  }
  try {
    const accounts = prompt ? await wallet.requestAccounts() : await wallet.getAccounts?.();
    if (attempt === version && Array.isArray(accounts)) showAccounts(accounts);
  } catch {
    if (prompt && attempt === version) status('Connection was not completed. You can try again.');
  } finally {
    if (prompt) headerWallet.disabled = connectMasked.disabled = byId('holder-connect').disabled = false;
  }
}
for (const button of [headerWallet, connectMasked]) {
  button.addEventListener('click', () => syncWallet(true));
}
function restoreWallet() {
  if (!connectMasked.disabled) void syncWallet(false);
}
byId('holder-connect').onclick = () => holderAddress ? loadHoldings(holderAddress) : syncWallet(true);
window.addEventListener('focus', restoreWallet);
window.addEventListener('load', restoreWallet);
restoreWallet();
