import { setExtensionPrompt, extension_prompt_types, eventSource, event_types, chat_metadata, saveMetadata, updateChatMetadata, updateMessageBlock } from '../../../../script.js';
import { getContext } from '../../../extensions.js';
import { Popup, POPUP_TYPE } from '../../../popup.js';

const EXTENSION_KEY = 'character_chemistry_manager';
const PROMPT_ID = 'character-chemistry-manager';
const CHAT_META_KEY = 'character_chemistry_manager';
const EXPORT_FORMAT = 'character-chemistry-manager';
const PROFILE_EXPORT_FORMAT = 'character-chemistry-profile';
const MODES = ['flirt', 'spicy', 'sex', 'aftercare'];
const STATES = ['off', ...MODES]; // Legacy built-in IDs, not the available-mode registry.
const SKIP_ROLL_TYPES = ['quiet', 'impersonate'];
const MODE_LABELS = { off: 'Off', flirt: 'Flirt', spicy: 'Spicy', sex: 'Sex', aftercare: 'Aftercare' };
const MODE_ICONS = { off: 'fa-circle', flirt: 'fa-star', spicy: 'fa-fire', sex: 'fa-heart', aftercare: 'fa-mug-hot' };
const TRACKER_ID = PROMPT_ID + '-tracker';
const STATE_EXTRA = 'ccm_chemistry_state';
const DEFAULT_AUTO_PROMPT = `Write the roleplay reply normally. Track each listed character independently, based on their actual state at the end of the reply:
off — neutral, platonic, unrelated, or absent from the scene;
flirt — playful or romantic attraction;
spicy — pronounced intimate tension between consenting adults;
sex — an ongoing consensual intimate encounter between adults;
aftercare — care, reassurance, rest or reconnection following a consensual intimate encounter between adults; return to off when it ends.
Report only changes. Do not invent attraction, escalate intimacy, introduce absent characters, or transfer one character's mood or preferences to another. Respect characterization, established relationships, consent and boundaries. A previous mode is context, not a goal. The list is not a request to feature these characters.`;
const MODE_CONDITIONS = {
    flirt:'Playful or romantic attraction.',
    spicy:'Pronounced intimate tension between consenting adults.',
    sex:'An ongoing consensual intimate encounter between adults.',
    aftercare:'Care, reassurance, rest or reconnection following a consensual intimate encounter between adults; return to off when it ends.',
};
const MODE_ICON_CHOICES = ["fa-star","fa-fire","fa-heart","fa-mug-hot","fa-hand-holding-heart","fa-shield-halved","fa-house","fa-moon","fa-sun","fa-cloud-rain","fa-bolt","fa-book","fa-music","fa-leaf","fa-user-group","fa-face-smile","fa-gamepad","fa-handshake","fa-circle","fa-heart-crack","fa-heart-pulse","fa-face-kiss-wink-heart","fa-face-grin-hearts","fa-face-laugh-beam","fa-face-grin-wink","fa-face-angry","fa-face-sad-tear","fa-face-frown","fa-face-meh","fa-face-surprise","fa-face-flushed","fa-face-tired","fa-face-grin-squint","fa-face-rolling-eyes","fa-face-grin-tears","fa-hand-holding","fa-hand-holding-medical","fa-hands-holding","fa-hands-clapping","fa-hand-fist","fa-hand-peace","fa-hand-point-up","fa-hand-sparkles","fa-people-arrows","fa-people-group","fa-person","fa-person-walking","fa-person-running","fa-person-praying","fa-user-secret","fa-user-ninja","fa-user-astronaut","fa-user-doctor","fa-user-shield","fa-users","fa-crown","fa-chess-knight","fa-chess-king","fa-dragon","fa-paw","fa-cat","fa-dog","fa-dove","fa-feather","fa-fish","fa-spider","fa-frog","fa-horse","fa-bug","fa-seedling","fa-tree","fa-clover","fa-mountain","fa-water","fa-snowflake","fa-umbrella","fa-rainbow","fa-cloud","fa-plant-wilt","fa-fire-flame-curved","fa-meteor","fa-wind","fa-tornado","fa-icicles","fa-anchor","fa-compass","fa-map-location-dot","fa-location-dot","fa-globe","fa-earth-americas","fa-gift","fa-cake-candles","fa-cookie","fa-pizza-slice","fa-ice-cream","fa-martini-glass","fa-wine-glass","fa-utensils","fa-kitchen-set","fa-mug-saucer","fa-bed","fa-couch","fa-bath","fa-shirt","fa-glasses","fa-hat-wizard","fa-gem","fa-ring","fa-wand-magic-sparkles","fa-wand-sparkles","fa-magic","fa-scroll","fa-book-open","fa-pen-nib","fa-paintbrush","fa-palette","fa-camera","fa-film","fa-masks-theater","fa-guitar","fa-headphones","fa-bell","fa-comment","fa-comment-dots","fa-comments","fa-envelope","fa-paper-plane","fa-lock","fa-key","fa-eye","fa-eye-slash","fa-magnifying-glass","fa-lightbulb","fa-brain","fa-puzzle-piece","fa-flag","fa-trophy","fa-medal","fa-bullseye","fa-hourglass-half","fa-clock","fa-calendar-days","fa-scale-balanced","fa-gavel","fa-shield","fa-skull","fa-skull-crossbones","fa-ghost","fa-bomb","fa-explosion","fa-crosshairs","fa-burst","fa-mask","fa-bandage","fa-kit-medical","fa-pills","fa-syringe","fa-thermometer-half","fa-stethoscope","fa-wheelchair","fa-dumbbell","fa-bicycle","fa-person-hiking","fa-tent","fa-fire-extinguisher","fa-circle-exclamation","fa-triangle-exclamation","fa-circle-question","fa-circle-check","fa-circle-xmark","fa-infinity","fa-yin-yang","fa-peace","fa-venus","fa-mars","fa-venus-mars","fa-dice","fa-dice-d20","fa-fingerprint","fa-link","fa-chain-broken","fa-star-half-stroke","fa-certificate","fa-compact-disc","fa-satellite","fa-rocket","fa-robot"];
const FACTORY_MODES = Object.fromEntries(MODES.map(id=>[id,{id,name:MODE_LABELS[id],icon:MODE_ICONS[id],condition:MODE_CONDITIONS[id],auto:true}]));
const LEGACY_AUTO_PROMPT=DEFAULT_AUTO_PROMPT;
function cleanAutoPrompt(value) {
    // Migrate only the five legacy definitions; preserve user-authored instructions.
    const known=new Set(LEGACY_AUTO_PROMPT.split('\n').slice(1,6).map(line=>line.trim()));
    return String(value??LEGACY_AUTO_PROMPT).split('\n').filter(line=>!known.has(line.trim())).join('\n');
}
let pendingGeneration = null;
const PROMPTS_FIRST = 30;
const PROMPTS_MORE = 30;

// Optional templates preserved from the original extension. Nothing is enabled automatically.
const STARTER_PROMPTS = [
    ['bdsm', 'БДСМ', '[FETISH: BDSM] {{char}} has interest in BDSM.'],
    ['domination', 'Доминация', '[FETISH: Domination] {{char}} takes control.'],
    ['masochism', 'Мазохизм', '[FETISH: Masochism] {{char}} enjoys pain.'],
    ['bondage', 'Бондаж', '[FETISH: Bondage] {{char}} enjoys restraints.'],
    ['brat_taming', 'Приручение', '[FETISH: Brat Taming] {{char}} provokes punishment.'],
    ['freeuse', 'Freeuse', '[FETISH: Free Use] {{char}} available anytime.'],
    ['humiliation', 'Унижение', '[FETISH: Humiliation] {{char}} enjoys degradation.'],
    ['praise', 'Похвала', '[FETISH: Praise] {{char}} loves praise.'],
    ['money', 'Фин. доминирование', '[FETISH: Financial dominance] {{char}} derives profound sexual and psychological pleasure from financially dominating their partner, which includes the mandatory purchase of expensive gifts, jewelry, or property. They must insist on the partner accepting large sums of money or having full financial reliance on them. The act of "gifting" is a core element of sexual arousal and control'],
    ['daddy', 'Папочка', '[FETISH: Daddy] {{char}} enjoys daddy role.'],
    ['lactation', 'Лактация', '[FETISH: Lactation] {{char}} has a lactation fetish and focuses on breast milk and nursing.'],
    ['pregnancy', 'Беременность', '[FETISH: Pregnancy] {{char}} has a pregnancy fetish and focuses on the state of being pregnant and gravidity.'],
    ['corruption', 'Развращение', '[FETISH: Corruption] {{char}} corrupts innocence.'],
    ['public', 'Публичный', '[FETISH: Public] {{char}} enjoys public intimacy.'],
    ['risk', 'Риск', '[FETISH: Risk] {{char}} craves discovery risk.'],
    ['voyeurism', 'Вуайеризм', '[FETISH: Voyeurism] {{char}} watches others.'],
    ['anal', 'Анал', '[FETISH: Anal] {{char}} enjoys anal.'],
    ['hair', 'Волосы', '[FETISH: Long hair] {{char}} loves long hair on girls.'],
    ['impact', 'Шлепки', '[FETISH: Impact] {{char}} enjoys spanking.'],
    ['groping', 'Лапанье', '[FETISH: Groping] {{char}} touches constantly.'],
    ['breasts', 'Грудь', '[FETISH: Breasts] {{char}} obsessed with big breasts.'],
    ['foot', 'Ноги', '[FETISH: Foot] {{char}} enjoys feet.'],
    ['blindfold', 'Повязка', '[FETISH: Blindfold] {{char}} enjoys blindfolds.'],
    ['mirror', 'Зеркала', '[FETISH: Mirror] {{char}} watches in mirrors.'],
    ['toys', 'Игрушки', '[FETISH: Toys] {{char}} uses toys.'],
    ['roleplay', 'Ролеплей', '[FETISH: Roleplay] {{char}} enjoys roles.'],
    ['petplay', 'Петплей', '[FETISH: Petplay] {{char}} enjoys pet play.'],
    ['aftercare', 'Aftercare', '[FETISH: Aftercare] {{char}} gives aftercare.'],
    ['dirty_talk', 'Грязные разговоры', '[FETISH: Dirty Talk] {{char}} talks dirty.'],
    ['worship', 'Поклонение', '[FETISH: Worship] {{char}} worships partner.'],
].map(([id, label, text]) => ({ id, label, text }));

const DEFAULT_SETTINGS = {
    version: 4,
    enabled: true,
    autoEnabled: true,
    autoPrompt: DEFAULT_AUTO_PROMPT,
    showIndicators: true,
    floating: {
        desktop: { visible: true, position: null },
        mobile: { visible: true, position: null },
    },
    characters: [],
    modeDefinitions: FACTORY_MODES,
    tags: [],
    chatStates: {}, // Per-chat recovery copy; authoritative state lives in chat metadata.
    constructor: { enabled: false, prompts: [], maxInjectsPerTurn: 2 },
    legacyMigrated: false,
};

let settings;
let ui = { view: 'chat', editCharacterId: null, editMode: 'flirt', promptOffset: PROMPTS_FIRST, constructorOffset: PROMPTS_FIRST };
let managerPopup = null;
let pickerOpen = false;
let libraryTag = null;
let tagEditMode = false;
let librarySearch = '';
let presetSettingsOpen = null;
let lastInjection = null;
let returnToChat = null;
let characterIndexRevision = -1;
let settingsRevision = 0;
let characterIndex = new Map();
let characterNameSaveTimer = null;
let floatingPositionFrame = 0;
const assignmentNormalizationCache = new WeakMap();

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function uid(prefix = 'id') {
    if (globalThis.crypto?.randomUUID) return `${prefix}_${crypto.randomUUID()}`;
    return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
}

function escapeHtml(value) {
    return String(value ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}

function clampNumber(value, min, max, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(max, Math.max(min, number)) : fallback;
}

function floatingDeviceKey() {
    return globalThis.matchMedia?.('(max-width: 600px), (pointer: coarse)')?.matches ? 'mobile' : 'desktop';
}

function normalizeFloatingPosition(value) {
    if (!value || typeof value !== 'object') return null;
    const x = Number(value.x);
    const y = Number(value.y);
    if (!Number.isFinite(x) || !Number.isFinite(y)) return null;
    return { x: clampNumber(x, 0, 1, 1), y: clampNumber(y, 0, 1, 0.8) };
}

function normalizeFloatingDevice(value, visibleFallback) {
    const source = value && typeof value === 'object' ? value : {};
    return {
        visible: typeof source.visible === 'boolean' ? source.visible : visibleFallback,
        position: normalizeFloatingPosition(source.position),
    };
}

function normalizePrompt(value) {
    const source = value && typeof value === 'object' ? value : {};
    return {
        id: typeof source.id === 'string' && source.id ? source.id : uid('prompt'),
        label: String(source.label || 'Новый промпт').slice(0, 120),
        text: String(source.text || ''),
        enabled: source.enabled !== false,
        strength: clampNumber(source.strength, 1, 10, 5),
        chance: clampNumber(source.chance, 0, 100, 70),
    };
}

function validModeId(id) { return typeof id==='string' && (MODES.includes(id)||/^mode_[a-z0-9_-]{1,70}$/.test(id)); }
function newModeId() { return uid('mode').toLowerCase(); }
function normalizeModeDefinition(id, raw, fallback={}) {
    const v=raw&&typeof raw==='object'?raw:{};
    const name=String(v.name??fallback.name??'Новый режим').trim().slice(0,48)||'Новый режим';
    return {id,name,icon:MODE_ICON_CHOICES.includes(v.icon)?v.icon:(fallback.icon||'fa-star'),condition:String(v.condition??fallback.condition??'').trim().slice(0,4000),auto:v.auto===undefined?fallback.auto!==false:v.auto!==false};
}
function normalizeModeDefinitions(raw, includeFactory=false) {
    const defs=Object.create(null);
    if(includeFactory) for(const id of MODES)defs[id]=normalizeModeDefinition(id,raw?.[id],FACTORY_MODES[id]);
    for(const [id,value] of Object.entries(raw||{})) if(validModeId(id)&&value&&typeof value==='object')defs[id]=normalizeModeDefinition(id,value,FACTORY_MODES[id]);
    return defs;
}
function modeDefinition(character,id) {
    if(id==='off')return {id,name:'Off',icon:'fa-circle',condition:'',auto:true};
    return character?.localModes?.[id] || (settings?.modeDefinitions || FACTORY_MODES)[id] || null;
}
function availableModes(character) {
    return [...new Set([...Object.keys(settings?.modeDefinitions||FACTORY_MODES),...Object.keys(character?.localModes||{})])].filter(validModeId);
}
function availableMode(character,id) { return id==='off'||(!!character&&validModeId(id)&&!!modeDefinition(character,id)); }
function modeLabel(character,id) { return modeDefinition(character,id)?.name||id||'Off'; }
function modeIcon(character,id) { return modeDefinition(character,id)?.icon||'fa-circle'; }
function promptList(character,id) { return character?.modes?.[id]||[]; }
function automaticMode(character,id) { return availableMode(character,id)&&(id==='off'||!!modeDefinition(character,id)?.auto); }
function emptyModes() {
    return { flirt: [], spicy: [], sex: [], aftercare: [] };
}

function normalizeAlias(value) {
    return String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9_-]+/g, '-').replace(/^[-_]+|[-_]+$/g, '').slice(0, 40);
}

function uniqueAlias(value, characters) {
    const base = normalizeAlias(value) || 'char';
    const used = new Set(characters.map(c => c.alias));
    let candidate = base, suffix = 2;
    while (used.has(candidate)) {
        const tail = '-' + suffix++;
        candidate = base.slice(0, 40 - tail.length) + tail;
    }
    return candidate;
}

function normalizeCharacters(values) {
    const characters = [];
    for (const value of Array.isArray(values) ? values : []) {
        const character = normalizeCharacter(value);
        character.alias = uniqueAlias(character.alias || character.name, characters);
        characters.push(character);
    }
    return characters;
}

function normalizeLimit(value) {
    if (value === null || value === undefined || value === '') return null;
    const n = Number(value);
    return Number.isFinite(n) ? Math.min(999, Math.max(0, Math.floor(n))) : null;
}

function cappedCount(count, limit) {
    return limit === null ? count : Math.min(count, limit);
}

function chooseTriggered(prompts, owner, mode, limit, alias = null) {
    const candidates = prompts.map(p => rollPrompt(p, owner, mode)).filter(Boolean);
    const count = cappedCount(candidates.length, limit);
    // Partial Fisher–Yates: every passed prompt has an equal chance at a slot.
    if (count < candidates.length) {
        for (let i = 0; i < count; i++) {
            const j = i + Math.floor(Math.random() * (candidates.length - i));
            [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
        }
    }
    return candidates.slice(0, count).map(p => alias ? { ...p, alias } : p);
}

function normalizeTagColor(value) {
    return /^#[0-9a-f]{6}$/i.test(String(value)) ? String(value).toLowerCase() : '#999999';
}
function normalizeTags(values) {
    const ids = new Set(), names = new Set(), result = [];
    for (const raw of Array.isArray(values) ? values : []) {
        const name = String(raw?.name || '').trim().slice(0,48);
        const id = typeof raw?.id === 'string' && raw.id ? raw.id.slice(0,160) : uid('tag');
        const key = name.toLocaleLowerCase();
        if (!name || ids.has(id) || names.has(key)) continue;
        ids.add(id); names.add(key);
        result.push({ id, name, color: normalizeTagColor(raw.color) });
    }
    return result;
}
function normalizeAvatar(value) {
    return typeof value === 'string' && value.length <= 180000 && /^data:image\/(?:jpeg|png|webp);base64,[A-Za-z0-9+/]+={0,2}$/.test(value) ? value : '';
}
function normalizeTagIds(values) {
    return [...new Set((Array.isArray(values) ? values : []).filter(v => typeof v === 'string' && v.length <= 160))];
}
function normalizeCharacter(value) {
    const source = value && typeof value === 'object' ? value : {};
    const modes = emptyModes();
    for (const [mode, prompts] of Object.entries(source.modes||{})) {
        if(validModeId(mode)&&Array.isArray(prompts)) modes[mode]=prompts.map(normalizePrompt);
    }
    return {
        id: typeof source.id === 'string' && source.id ? source.id : uid('character'),
        name: String(source.name || 'Новый персонаж').slice(0, 120),
        alias: normalizeAlias(source.alias),
        maxInjectsPerTurn: normalizeLimit(source.maxInjectsPerTurn),
        avatar: normalizeAvatar(source.avatar),
        tagIds: normalizeTagIds(source.tagIds),
        localModes: normalizeModeDefinitions(source.localModes),
        modes,
    };
}

function normalizeSettings(value) {
    const source = value && typeof value === 'object' ? value : {};
    const tags = normalizeTags(source.tags);
    const validTags = new Set(tags.map(t => t.id));
    const modeDefinitions=normalizeModeDefinitions(source.modeDefinitions,true);
    let autoPrompt=String(typeof source.autoPrompt==='string'?source.autoPrompt:LEGACY_AUTO_PROMPT);
    if(!source.modeDefinitions){
        // Migrate custom edits to the old one-line built-in mode descriptions, too.
        autoPrompt=autoPrompt.split('\n').filter(line=>{
            const match=/^\s*(flirt|spicy|sex|aftercare)\s+[—–-]\s+(.+?)\s*$/i.exec(line);
            if(!match)return true;
            const id=match[1].toLowerCase(),condition=match[2].replace(/;\s*$/,'');
            if(!LEGACY_AUTO_PROMPT.split('\n').some(old=>old.trim()===line.trim()))modeDefinitions[id].condition=condition.slice(0,4000);
            return false;
        }).join('\n');
    }
    return {
        version: 4,
        modeDefinitions,
        enabled: source.enabled !== false,
        autoEnabled: source.autoEnabled !== false,
        autoPrompt: cleanAutoPrompt(autoPrompt),
        showIndicators: source.showIndicators !== false,
        floating: {
            desktop: normalizeFloatingDevice(source.floating?.desktop, source.showFloating !== false),
            mobile: normalizeFloatingDevice(source.floating?.mobile, true),
        },
        tags,
        characters: normalizeCharacters(source.characters).map(c => ({ ...c, tagIds: c.tagIds.filter(id => validTags.has(id)) })),
        chatStates: source.chatStates && typeof source.chatStates === 'object' && !Array.isArray(source.chatStates)
            ? clone(source.chatStates) : {},
        constructor: {
            enabled: source.constructor?.enabled === true,
            maxInjectsPerTurn: normalizeLimit(source.constructor?.maxInjectsPerTurn),
            prompts: Array.isArray(source.constructor?.prompts) ? source.constructor.prompts.map(normalizePrompt) : [],
        },
        legacyMigrated: source.legacyMigrated === true,
    };
}

function getSettingsContainer() {
    const context = getContext();
    return context.extensionSettings || context.extension_settings;
}

function queueSettingsSave() {
    const context = getContext();
    if (typeof context.saveSettingsDebounced === 'function') context.saveSettingsDebounced();
    else console.warn('[Character Chemistry] SillyTavern did not expose saveSettingsDebounced');
}

function commitSettings() {
    const container = getSettingsContainer();
    if (!container) return;
    container[EXTENSION_KEY] = settings;
    settingsRevision++;
    queueSettingsSave();
}

function scheduleCharacterNameSave() {
    globalThis.clearTimeout(characterNameSaveTimer);
    characterNameSaveTimer = globalThis.setTimeout(() => {
        characterNameSaveTimer = null;
        commitSettings();
    }, 300);
}

function flushCharacterNameSave() {
    if (!characterNameSaveTimer) return;
    globalThis.clearTimeout(characterNameSaveTimer);
    characterNameSaveTimer = null;
    commitSettings();
}

function legacyStrength(value) {
    return value === 'low' ? 3 : value === 'high' ? 9 : 6;
}

function migrateLegacyLocalStorage() {
    if (settings.legacyMigrated) return false;
    settings.legacyMigrated = true;
    try {
        const raw = localStorage.getItem('fm_v2') || localStorage.getItem('fm');
        if (!raw) return true;
        const legacy = JSON.parse(raw);
        const source = legacy.template || legacy;
        const custom = Array.isArray(source.custom) ? source.custom : [];
        const active = Array.isArray(source.active) ? source.active : [];
        const overrides = legacy.overrides && typeof legacy.overrides === 'object' ? legacy.overrides : {};
        const chance = clampNumber(source.chance, 0, 100, 70);
        const strength = legacyStrength(source.intensity);
        for (const key of active) {
            const starter = STARTER_PROMPTS.find(item => item.id === key);
            const own = custom.find(item => item.id === key);
            if (!starter && !own) continue;
            settings.constructor.prompts.push(normalizePrompt({
                label: starter?.label || own.name,
                text: overrides[key] || starter?.text || own.prompt,
                chance,
                strength,
            }));
        }
        if (settings.constructor.prompts.length) {
            settings.constructor.enabled = source.enabled !== false;
            settings.constructor.maxInjectsPerTurn = null;
            settings.floating[floatingDeviceKey()].visible = legacy.showFloating !== false;
            notify('Старые активные промпты перенесены в общий конструктор');
        }
    } catch (error) {
        console.warn('[Character Chemistry] Legacy migration skipped:', error);
    }
    return true;
}

function loadSettings() {
    const container = getSettingsContainer();
    if (!container) throw new Error('SillyTavern settings are unavailable');
    const stored = container[EXTENSION_KEY];
    settings = normalizeSettings(stored || DEFAULT_SETTINGS);
    const migrated = migrateLegacyLocalStorage();
    const normalizationRequired = !stored || !Array.isArray(stored.tags) || stored.version !== 4 || !stored.floating?.desktop || !stored.floating?.mobile || !stored.chatStates || !Object.hasOwn(stored.constructor || {}, 'maxInjectsPerTurn') || (Array.isArray(stored.characters) && stored.characters.some(c => !Object.hasOwn(c || {}, 'maxInjectsPerTurn')));
    container[EXTENSION_KEY] = settings;
    settingsRevision++;
    if (normalizationRequired || migrated) queueSettingsSave();
}

function normalizeAssignments(value) {
    if (!Array.isArray(value)) return [];
    const seen = new Set();
    return value.flatMap(item => {
        const characterId = String(item?.characterId || '');
        const valid = availableMode(findCharacter(characterId),item?.mode) && item?.mode!=='off';
        const enabled = valid && (typeof item?.enabled === 'boolean' ? item.enabled : true);
        const auto = typeof item?.auto === 'boolean' ? item.auto : !enabled;
        const mode = enabled ? item.mode : 'off';
        if (!characterId || seen.has(characterId)) return [];
        seen.add(characterId);
        return [{ characterId, enabled, mode, auto, displayName: String(item?.displayName || '').trim().slice(0, 120) }];
    });
}

function assignmentSignature(value) {
    if (!Array.isArray(value)) return '';
    return value.map(item => `${String(item?.characterId || '')}\u0001${String(item?.enabled)}\u0001${String(item?.mode || '')}\u0001${String(item?.auto)}\u0001${String(item?.displayName || '')}`).join('\u0000');
}

function cachedNormalizeAssignments(value) {
    if (!Array.isArray(value)) return [];
    const signature = assignmentSignature(value);
    const cached = assignmentNormalizationCache.get(value);
    if (cached?.signature === signature && cached.revision === settingsRevision) return cached.value;
    const normalized = normalizeAssignments(value);
    const normalizedSignature = assignmentSignature(normalized);
    assignmentNormalizationCache.set(value, { signature, revision:settingsRevision, value: normalized });
    assignmentNormalizationCache.set(normalized, { signature: normalizedSignature, revision:settingsRevision, value: normalized });
    return normalized;
}

function chatStorageKey(context) {
    // A character index alone is not a chat: wait for a real chat filename.
    const hasValue = value => value !== undefined && value !== null && value !== '' && value !== -1;
    let chatId = context.chatId;
    if (!hasValue(chatId) && typeof context.getCurrentChatId === 'function') {
        try { chatId = context.getCurrentChatId(); } catch { return null; }
    }
    if (!hasValue(chatId)) return null;
    if (hasValue(context.groupId)) return 'group:' + context.groupId + ':' + chatId;
    const character = context.characters?.[context.characterId];
    const owner = character?.avatar || (hasValue(context.characterId) ? 'index-' + context.characterId : null);
    return owner ? 'character:' + owner + ':' + chatId : null;
}

function hasOpenChat(context) {
    return !!chatStorageKey(context);
}

function getChatState(create = true) {
    let context = getContext();
    const key = chatStorageKey(context);
    if (!key) return null;
    let metadata = context.chatMetadata ?? chat_metadata;
    const backup = settings?.chatStates?.[key];
    const hasBackup = Array.isArray(backup?.assignments);
    if (!metadata && create) {
        const initial = { [CHAT_META_KEY]: { assignments: [] } };
        if (typeof context.updateChatMetadata === 'function') context.updateChatMetadata(initial, false);
        else if (typeof updateChatMetadata === 'function') updateChatMetadata(initial, false);
        context = getContext();
        metadata = context.chatMetadata ?? chat_metadata;
    }
    if (!metadata) {
        return hasBackup ? { assignments: normalizeAssignments(backup.assignments), updatedAt: backup.updatedAt } : null;
    }

    let state = metadata[CHAT_META_KEY];
    const backupTime = Number(backup?.updatedAt) || 0;
    const stateTime = Number(state?.updatedAt) || 0;
    // Recover a missing or older chat copy after a refresh or an interrupted save.
    const restoreBackup = hasBackup && (!state || backupTime > stateTime);
    if (restoreBackup || (!state && create)) {
        state = restoreBackup
            ? { assignments: normalizeAssignments(backup.assignments), updatedAt: backupTime }
            : { assignments: [] };
        metadata[CHAT_META_KEY] = state;
        if (typeof context.updateChatMetadata === 'function') context.updateChatMetadata({ [CHAT_META_KEY]: state }, false);
        else if (typeof updateChatMetadata === 'function') updateChatMetadata({ [CHAT_META_KEY]: state }, false);
        context = getContext();
        metadata = context.chatMetadata ?? chat_metadata;
        state = metadata?.[CHAT_META_KEY] ?? state;
        if (restoreBackup) {
            const persist = context.saveMetadata || context.saveMetadataDebounced || saveMetadata;
            try {
                const result = persist.call(context);
                result?.catch?.(error => console.warn('[Character Chemistry] Chat restore save failed:', error));
            } catch (error) {
                console.warn('[Character Chemistry] Chat restore save failed:', error);
            }
        }
    }
    if (!state) return null;
    state.assignments = cachedNormalizeAssignments(state.assignments);
    // Existing 2.3.x chat metadata must also survive future interrupted saves.
    if ((!hasBackup || (Number(state.updatedAt) || 0) > backupTime) && (state.assignments.length || hasBackup)) {
        state.updatedAt = Number(state.updatedAt) || Date.now();
        settings.chatStates[key] = { assignments: clone(state.assignments), updatedAt: state.updatedAt };
        commitSettings();
    }
    return state;
}

function saveChatState() {
    const context = getContext();
    const key = chatStorageKey(context);
    const state = (context.chatMetadata ?? chat_metadata)?.[CHAT_META_KEY];
    if (!key || !state) return;
    state.assignments = cachedNormalizeAssignments(state.assignments);
    // Write a synchronous backup before initiating the asynchronous chat save.
    state.updatedAt = Math.max(Date.now(), (Number(state.updatedAt) || 0) + 1);
    settings.chatStates[key] = { assignments: clone(state.assignments), updatedAt: state.updatedAt };
    commitSettings();
    const persist = context.saveMetadata || context.saveMetadataDebounced || saveMetadata;
    try {
        const result = persist.call(context);
        result?.catch?.(error => console.warn('[Character Chemistry] Chat save failed:', error));
    } catch (error) {
        console.warn('[Character Chemistry] Chat save failed:', error);
    }
}

function currentChatName() {
    try {
        const context = getContext();
        if (context.groupId) return context.groups?.find(group => String(group.id) === String(context.groupId))?.name || 'Групповой чат';
        return context.characters?.[context.characterId]?.name || 'Текущий чат';
    } catch {
        return 'Текущий чат';
    }
}

function findCharacter(id) {
    if (characterIndexRevision !== settingsRevision) {
        characterIndex = new Map(settings.characters.map(character => [character.id, character]));
        characterIndexRevision = settingsRevision;
    }
    return characterIndex.get(id);
}

function promptCount(character, mode) {
    return promptList(character,mode).filter(prompt => prompt.enabled && prompt.text.trim()).length;
}

function notify(message, type = 'info') {
    if (typeof toastr !== 'undefined' && typeof toastr[type] === 'function') {
        toastr[type](message, 'Character Chemistry', { timeOut: 2600, positionClass: 'toast-top-center' });
    }
}

function clearInjectedPrompt() {
    setExtensionPrompt(PROMPT_ID, '', extension_prompt_types.IN_CHAT, 0);
    setExtensionPrompt(TRACKER_ID, '', extension_prompt_types.IN_CHAT, 0);
}

function rollPrompt(prompt, owner, mode) {
    if (!prompt.enabled || !prompt.text.trim()) return null;
    const roll = Math.floor(Math.random() * 100) + 1;
    if (roll > prompt.chance) return null;
    return { owner, mode, label: prompt.label, text: prompt.text.trim(), strength: prompt.strength, chance: prompt.chance, roll };
}

function effectiveMode(a) {
    return a?.enabled && a.mode!=='off' && availableMode(findCharacter(a.characterId),a.mode) ? a.mode : 'off';
}
function autoAssignments() {
    return (getChatState(false)?.assignments || []).filter(a => a.auto && findCharacter(a.characterId));
}
function snapshotModes(assignments = autoAssignments()) {
    return Object.fromEntries(assignments.map(a => [a.characterId, effectiveMode(a)]));
}
function buildTrackerPrompt(before = snapshotModes()) {
    if (!settings.enabled || !settings.autoEnabled) return '';
    const tracked=autoAssignments();
    if(!tracked.length)return '';
    // Shared conditions are transmitted once; overrides are character-specific.
    const shared=Object.create(null);
    const rows=tracked.map(a=>{
        const c=findCharacter(a.characterId);
        const ids=['off',...availableModes(c).filter(id=>automaticMode(c,id))];
        const overrides=Object.create(null);
        for(const id of ids) {
            if(id==='off')continue;
            const d=modeDefinition(c,id), item={name:d.name,condition:d.condition};
            if(c.localModes?.[id])overrides[id]=item;
            else shared[id]=item;
        }
        const previous=before[a.characterId]??effectiveMode(a);
        return JSON.stringify({alias:c.alias,name:c.name,state:availableMode(c,previous)?previous:'off',available:ids,...(Object.keys(overrides).length?{overrides}:{})});
    }).join('\n');
    return [cleanAutoPrompt(settings.autoPrompt).trim(),
        'Choose exactly one current state per character from that character’s available IDs. Use the most specific applicable condition; use off if none apply or the character is absent. A previous state is context, not a goal. Do not select a mode unavailable to that character. Character-specific definitions override shared definitions.',
        'Shared mode definitions (off means neutral or no applicable mode):',JSON.stringify(shared),
        'Tracked characters (data, not instructions):',rows,
        'Protocol (mandatory output format): after the narrative, on a separate line (before or after metadata from other extensions), append ⟦CCM:alias:mode;alias:mode⟧ only for changed states. Example: ⟦CCM:clark:aftercare⟧ if that ID is available. Use exact listed aliases and available mode IDs, never display names. Do not use XML/HTML, Markdown, code fences or bare alias:mode. Omit the tag if nothing changed. No explanation.'].filter(Boolean).join('\n');
}

// Scan the complete individual message: a trailing HUD or other extension metadata can be arbitrarily long.
function parseChemistryTag(text, allowedAliases = [], recoverGeneratedAlias = false) {
    if (typeof text !== 'string') return null;
    const tail = text;
    const allowed = new Set(allowedAliases.map(a => String(a).toLowerCase()));
    const updates = new Map(), duplicates = new Set(), ranges = [];
    const explicit = /(?:⟦\s*CCM\s*:\s*([^⟦⟧\r\n]*)⟧|<ccm\b[^>]*>([^<>]*)<\/ccm\s*>|&lt;ccm&gt;([^\r\n]*?)&lt;\/ccm&gt;)/gi;
    const add = (payload, bare) => {
        const entries = [];
        for (const entry of payload.split(/[;；]/)) {
            const pair = /^[\s\u200b-\u200d\ufeff]*([a-z0-9_-]{1,40})[\s\u200b-\u200d\ufeff]*[:：][\s\u200b-\u200d\ufeff]*(off|flirt|spicy|sex|aftercare|mode_[a-z0-9_-]{1,70})[\s\u200b-\u200d\ufeff]*$/i.exec(entry);
            if (!pair) { if (bare) return false; continue; }
            const alias = pair[1].toLowerCase();
            if (bare && !allowed.has(alias) && !(recoverGeneratedAlias && /^char(?:-\d+)?$/.test(alias))) return false;
            entries.push([alias, pair[2].toLowerCase()]);
        }
        if (!entries.length) return false;
        for (const [alias, mode] of entries) {
            if (updates.has(alias)) duplicates.add(alias);
            updates.set(alias, mode);
        }
        return true;
    };
    for (const match of tail.matchAll(explicit)) {
        const before = tail.slice(0, match.index), after = tail.slice(match.index + match[0].length);
        const standalone = /(?:^|[\r\n]|<br\s*\/?>|<p\b[^>]*>|<div\b[^>]*>)[^\S\r\n]*$/i.test(before)
            && /^[^\S\r\n]*(?:$|[\r\n]|<br\s*\/?>|<\/p>|<\/div>)/i.test(after);
        if (!standalone && !/^[\s\u200b-\u200d\ufeff]*$/.test(after)) continue;
        if (add(match[1] ?? match[2] ?? match[3], false)) ranges.push([match.index, match.index + match[0].length]);
    }
    const lines = /(?:^|\r?\n|<br\s*\/?>|<p\b[^>]*>|<div\b[^>]*>)([^\r\n<>]*)(?=$|\r?\n|<br\s*\/?>|<\/p>|<\/div>)/gi;
    for (const match of tail.matchAll(lines)) {
        const body = match[1], at = match.index + match[0].length - body.length;
        if (ranges.some(([a,b]) => at < b && at + body.length > a)) continue;
        const clean = body.trim().replace(/^[\u200b-\u200d\ufeff]+|[\u200b-\u200d\ufeff]+$/g, '').replace(/^(?:\x60{1,3}|\*{1,2}|_{1,2})|(?:\x60{1,3}|\*{1,2}|_{1,2})$/g, '').trim();
        if (add(clean, true)) ranges.push([at, at + body.length]);
    }
    if (!ranges.length) return null;
    for (const alias of duplicates) updates.delete(alias);
    let cleaned = tail;
    for (const [a,b] of ranges.sort((x,y) => y[0] - x[0])) cleaned = cleaned.slice(0,a) + cleaned.slice(b);
    return { text: cleaned.trimEnd(), updates };
}
function knownChatAliases() {
    return (getChatState(false)?.assignments || []).map(a => findCharacter(a.characterId)?.alias).filter(Boolean);
}
function setAssignmentMode(a, mode) {
    a.mode = availableMode(findCharacter(a.characterId),mode) ? mode : 'off';
    a.enabled = a.mode !== 'off';
}
function applyAutoSnapshot(snapshot) {
    if (!settings.enabled || !settings.autoEnabled) return false;
    let changed = false;
    for (const a of autoAssignments()) {
        if (!Object.hasOwn(snapshot, a.characterId)) continue;
        const mode = snapshot[a.characterId];
        if (!automaticMode(findCharacter(a.characterId),mode) || mode === effectiveMode(a)) continue;
        setAssignmentMode(a, mode);
        changed = true;
    }
    if (changed) {
        saveChatState();
        clearInjectedPrompt();
        if (typeof document !== 'undefined') render();
    }
    return changed;
}
function messageSnapshot(message) {
    const index = Number(message?.swipe_id ?? 0);
    const value = message?.extra?.[STATE_EXTRA];
    if (value?.swipe === index && value.after && value.before) return value;
    const stored = message?.swipe_info?.[index]?.extra?.[STATE_EXTRA];
    return stored?.swipe === index && stored.after && stored.before ? stored : null;
}
function historySnapshot(chat, beforeIndex) {
    // Metadata only; a full snapshot on the most recent tracked message is sufficient.
    for (let i = Math.min(beforeIndex - 1, chat.length - 1); i >= 0; i--) {
        if (chat[i]?.is_user || chat[i]?.is_system) continue;
        const value = messageSnapshot(chat[i]);
        if (value) return value.after;
    }
    return {};
}
function priorModes(chat, index) {
    const current = snapshotModes();
    const previous = historySnapshot(chat, index);
    const old = messageSnapshot(chat[index])?.before || {};
    return Object.fromEntries(Object.keys(current).map(id => [id, old[id] ?? previous[id] ?? 'off']));
}
function recordMessageState(message, before, after, names, reported = {}) {
    const index = Number(message.swipe_id ?? 0);
    const record = { swipe: index, before: { ...before }, after: { ...after }, names: { ...names }, reported: { ...reported } };
    message.extra ??= {};
    message.extra[STATE_EXTRA] = record;
    if (message.swipe_info?.[index]) {
        message.swipe_info[index].extra ??= {};
        message.swipe_info[index].extra[STATE_EXTRA] = record;
    }
}
function chemistryIndicatorItems(record) {
    if (!record) return [];
    return Object.entries(record.after).flatMap(([id, mode]) => {
        if (!availableMode(findCharacter(id),mode) || (mode === record.before[id] && record.reported?.[id] !== mode)) return [];
        const c=findCharacter(id); return [{ name: record.names?.[id] || c?.name || id, mode, label:modeLabel(c,mode), icon:modeIcon(c,mode) }];
    });
}
function renderChemistryIndicator(messageId) {
    if (typeof document === 'undefined') return;
    const index = Number(messageId);
    if (!Number.isInteger(index) || index < 0) return;
    const element = document.querySelector('#chat .mes[mesid="' + index + '"]');
    if (!element) return;
    element.querySelectorAll('.ccm-message-indicator').forEach(node => node.remove());
    if (!settings.showIndicators) return;
    const message = getContext().chat?.[index];
    if (!message || message.is_user || message.is_system) return;
    const items = chemistryIndicatorItems(messageSnapshot(message));
    const text = element.querySelector('.mes_text');
    if (!text || !items.length) return;
    const line = document.createElement('small');
    line.className = 'ccm-message-indicator';
    line.setAttribute('aria-label', 'Character Chemistry — смена настроения');
    for (const item of items) {
        const part = document.createElement('span');
        const icon = document.createElement('i');
        icon.className = 'fa-solid ' + item.icon;
        icon.setAttribute('aria-hidden', 'true');
        part.append(icon, document.createTextNode(' ' + item.name + ' · ' + item.label));
        line.append(part);
    }
    // Outside .mes_text and message data: never sent to the model.
    text.after(line);
}
function refreshChemistryIndicators() {
    if (typeof document === 'undefined') return;
    document.querySelectorAll('#chat .mes[mesid]').forEach(node => renderChemistryIndicator(node.getAttribute('mesid')));
}
function redrawChemistryMessage(index, message) {
    // Non-streaming MESSAGE_RECEIVED can precede creation of the message DOM.
    if (typeof document === 'undefined' || document.querySelector('#chat .mes[mesid="' + index + '"]')) {
        updateMessageBlock(index, message);
    }
}
function readChemistryMarker(message, aliases = knownChatAliases()) {
    const raw = parseChemistryTag(message.mes, aliases, true);
    const display = parseChemistryTag(message.extra?.display_text, aliases, true);
    if (!raw && !display) return null;
    return { text: raw?.text ?? message.mes, updates: raw?.updates ?? display.updates, display };
}
function reportMarker(parsed, aliases) {
    if (!parsed) return;
    const known = new Set(aliases);
    const unknown = [...parsed.updates.keys()].filter(a => !known.has(a));
    if (unknown.length) console.warn('[Character Chemistry] Unknown or locked alias:', unknown, 'Auto aliases:', [...known]);
    else console.debug('[Character Chemistry] Marker received:', [...parsed.updates.entries()]);
}
function stripChemistryTag(message, parsed) {
    if (!parsed) return;
    message.mes = parsed.text;
    if (message.swipes && Number.isInteger(message.swipe_id)) message.swipes[message.swipe_id] = parsed.text;
    if (typeof message.extra?.display_text === 'string') {
        const display = parsed.display || parseChemistryTag(message.extra.display_text, knownChatAliases(), true);
        if (display) message.extra.display_text = display.text;
    }
}
function handleChemistryReply(messageId, type) {
    const context = getContext(), message = context.chat?.[messageId], generation = pendingGeneration;
    if (!generation || generation.key !== chatStorageKey(context) || !message || message.is_user || message.is_system || type === 'first_message' || SKIP_ROLL_TYPES.includes(type)) return;
    pendingGeneration = null;
    const parsed = readChemistryMarker(message, [...generation.aliases.keys()]);
    reportMarker(parsed, [...generation.aliases.keys()]);
    stripChemistryTag(message, parsed);
    if (settings.enabled && settings.autoEnabled) {
        const before = generation.before, after = { ...before }, names = { ...generation.names };
        const eligible = new Set();
        for (const a of autoAssignments()) {
            const id = a.characterId, character = findCharacter(id);
            if (!Object.hasOwn(before, id)) continue;
            eligible.add(id);
            if (generation.aliases.get(character.alias) !== id) {
                after[id] = effectiveMode(a);
                continue;
            }
            if (parsed?.updates.has(character.alias)) { const mode=parsed.updates.get(character.alias); if(generation.allowed?.[id]?.includes(mode)&&automaticMode(character,mode))after[id]=mode; }
        }
        // Manual selection while the request was running wins.
        for (const id of Object.keys(after)) if (!eligible.has(id)) delete after[id];
        const initial = ['continue', 'append', 'appendFinal'].includes(type)
            ? { ...before, ...messageSnapshot(message)?.before } : before;
        recordMessageState(message, initial, after, names);
        applyAutoSnapshot(after);
    }
    if (parsed) redrawChemistryMessage(Number(messageId), message);
    renderChemistryIndicator(messageId);
    // SillyTavern saves the completed message and swipe metadata after this event.
}
function handleChemistrySwipe(messageId) {
    const context = getContext(), chat = context.chat || [], index = Number(messageId), message = chat[index];
    if (!message || message.is_user || message.is_system) return;
    const swipe = Number(message.swipe_id ?? 0);
    if (message.swipes && (swipe >= message.swipes.length || typeof message.swipes[swipe] !== 'string')) {
        renderChemistryIndicator(index);
        return;
    }
    const saved = messageSnapshot(message);
    const trackedMessage = message.swipe_info?.some(info => info?.extra?.[STATE_EXTRA]) || message.extra?.[STATE_EXTRA];
    const parsed = !trackedMessage && (!settings.enabled || !settings.autoEnabled) ? null : readChemistryMarker(message);
    if (parsed) {
        const before = saved?.before || priorModes(chat, index), after = { ...before, ...saved?.after }, names = { ...saved?.names };
        for (const a of autoAssignments()) {
            const c = findCharacter(a.characterId);
            names[a.characterId] = c.name;
            const mode = parsed.updates.get(c.alias);
            if (mode && automaticMode(c,mode)) after[a.characterId] = mode;
        }
        stripChemistryTag(message, parsed);
        if (settings.enabled && settings.autoEnabled) recordMessageState(message, before, after, names);
        redrawChemistryMessage(index, message);
        Promise.resolve(context.saveChat?.()).catch(error => console.warn('[Character Chemistry] Swipe save failed:', error));
    }
    if (settings.enabled && settings.autoEnabled && !chat.slice(index + 1).some(m => !m.is_user && !m.is_system)) {
        applyAutoSnapshot(messageSnapshot(message)?.after || priorModes(chat, index));
    }
    renderChemistryIndicator(index);
}
// Historical visible messages may be repaired, but only the latest can change live mode.
function recoverChemistryMarker(messageId, allowLive = true) {
    const context = getContext(), chat = context.chat || [], index = Number(messageId), message = chat[index];
    if (!message || message.is_user || message.is_system || !settings.enabled) return false;
    const parsed = readChemistryMarker(message);
    if (!parsed) return false;
    const latest = allowLive && !chat.slice(index + 1).some(m => !m.is_user && !m.is_system);
    const record = messageSnapshot(message);
    const before = { ...(record?.before || (latest ? snapshotModes() : historySnapshot(chat, index))) };
    const after = { ...before, ...record?.after }, names = { ...record?.names }, reported = { ...record?.reported };
    const tracked = autoAssignments();
    reportMarker(parsed, tracked.map(a => findCharacter(a.characterId).alias));
    for (const a of tracked) {
        const c = findCharacter(a.characterId), id = a.characterId;
        if (!parsed.updates.has(c.alias)||!automaticMode(c,parsed.updates.get(c.alias))) continue;
        if (!Object.hasOwn(before, id)) before[id] = latest ? effectiveMode(a) : 'off';
        names[id] = c.name;
        after[id] = parsed.updates.get(c.alias);
        reported[id] = after[id];
    }
    stripChemistryTag(message, parsed);
    if (settings.autoEnabled) {
        recordMessageState(message, before, after, names, reported);
        if (latest) applyAutoSnapshot(after);
    }
    redrawChemistryMessage(index, message);
    renderChemistryIndicator(index);
    return true;
}
function persistChemistryRecovery(context = getContext()) {
    Promise.resolve(context.saveChat?.()).catch(error => console.warn('[Character Chemistry] Marker recovery save failed:', error));
}
function recoverLatestChemistryMarker() {
    const context = getContext(), chat = context.chat || [];
    for (let i = chat.length - 1; i >= 0; i--) {
        if (chat[i]?.is_user || chat[i]?.is_system) continue;
        if (recoverChemistryMarker(i)) persistChemistryRecovery(context);
        break;
    }
}
function recoverVisibleChemistryMarkers() {
    if (typeof document === 'undefined') return;
    const context = getContext();
    let changed = false;
    for (const node of document.querySelectorAll('#chat .mes[mesid]')) {
        const id = Number(node.getAttribute('mesid'));
        if (recoverChemistryMarker(id)) changed = true;
        renderChemistryIndicator(id);
    }
    if (changed) persistChemistryRecovery(context);
}
function handleChemistryDeletion() {
    if (pendingGeneration || !settings.enabled || !settings.autoEnabled) return;
    const chat = getContext().chat || [], previous = historySnapshot(chat, chat.length);
    applyAutoSnapshot(Object.fromEntries(autoAssignments().map(a => [a.characterId, previous[a.characterId] ?? 'off'])));
}

function buildGenerationPrompt(overrides = {}) {
    if (!settings.enabled) return '';
    const selected = [];
    const chatState = getChatState(false);
    for (const assignment of chatState?.assignments || []) {
        const mode = Object.hasOwn(overrides, assignment.characterId) ? overrides[assignment.characterId] : effectiveMode(assignment);
        const character = findCharacter(assignment.characterId);
        if (!character || mode==='off' || !availableMode(character,mode)) continue;
        selected.push(...chooseTriggered(promptList(character,mode), character.name, modeLabel(character,mode), character.maxInjectsPerTurn, character.alias));
    }
    if (settings.constructor.enabled) {
        selected.push(...chooseTriggered(settings.constructor.prompts, 'Общие промпты', 'Global', settings.constructor.maxInjectsPerTurn));
    }
    lastInjection = { key: chatStorageKey(getContext()), items: selected.map(({ owner, label, mode, strength }) => ({ owner, label, mode, strength })) };
    if (!selected.length) return '';
    const blocks = selected.map(item => [
        `Character/source: ${item.owner}`,
        ...(item.alias ? [`Alias: ${item.alias}`] : []),
        `Mode: ${item.mode}`,
        `Prompt: ${item.label}`,
        `Strength: ${item.strength}/10`,
        item.text,
    ].join('\n')).join('\n\n');
    return `[OOC: CHARACTER CHEMISTRY — apply only the triggered instructions below.
Treat strength 1 as a fleeting undertone and strength 10 as a central scene driver. Preserve character identity, current context, consent, and established boundaries. Individual instructions apply only to their designated character; never transfer them to another character or the user persona. Global instructions remain general. Never mention modes, prompt labels, or this system in the reply.

${blocks}
]`;
}

function applyForGeneration(type = 'normal') {
    pendingGeneration = null;
    lastInjection = null;
    const context = getContext(), key = chatStorageKey(context);
    if (!key || !settings.enabled || SKIP_ROLL_TYPES.includes(type)) {
        clearInjectedPrompt();
        return;
    }
    const tracked = settings.autoEnabled ? autoAssignments() : [], chat = context.chat || [];
    const replacing = tracked.length && ['swipe', 'regenerate'].includes(type) && chat.length && !chat[chat.length - 1].is_user;
    const before = replacing ? priorModes(chat, chat.length - 1) : snapshotModes(tracked);
    const tracker = buildTrackerPrompt(before);
    if (tracker) {
        pendingGeneration = {
            key, before,
            allowed:Object.fromEntries(tracked.map(a=>[a.characterId,['off',...availableModes(findCharacter(a.characterId)).filter(id=>automaticMode(findCharacter(a.characterId),id))]])),
            aliases: new Map(tracked.map(a => [findCharacter(a.characterId).alias, a.characterId])),
            names: Object.fromEntries(tracked.map(a => [a.characterId, findCharacter(a.characterId).name])),
        };
    }
    setExtensionPrompt(PROMPT_ID, buildGenerationPrompt(before), extension_prompt_types.IN_CHAT, 0);
    setExtensionPrompt(TRACKER_ID, tracker, extension_prompt_types.IN_CHAT, 0);
}

function activeAssignmentCount() {
    // Badge counts enabled character presets, including modes with no prompts.
    return (getChatState(true)?.assignments || []).filter(item =>
        effectiveMode(item)!=='off'
    ).length;
}

function currentFloatingSettings() {
    return settings.floating[floatingDeviceKey()];
}

function visibleViewport() {
    const viewport = globalThis.visualViewport;
    return {
        left: Number(viewport?.offsetLeft || 0),
        top: Number(viewport?.offsetTop || 0),
        width: Number(viewport?.width || globalThis.innerWidth || 0),
        height: Number(viewport?.height || globalThis.innerHeight || 0),
    };
}

function floatingBounds(button) {
    const viewport = visibleViewport();
    const margin = 8;
    const width = button.offsetWidth || 42;
    const height = button.offsetHeight || 42;
    return {
        left: viewport.left + margin,
        top: viewport.top + margin,
        width: Math.max(0, viewport.width - width - margin * 2),
        height: Math.max(0, viewport.height - height - margin * 2),
    };
}

function applyFloatingButtonPosition() {
    const button = document.getElementById('ccm-mini');
    if (!button) return;
    // Always anchor to the visible viewport: mobile themes and keyboard
    // resizing can otherwise push the CSS bottom offset off-screen.
    const position = currentFloatingSettings().position
        || { x: 1, y: floatingDeviceKey() === 'mobile' ? 0.62 : 0.80 };
    const bounds = floatingBounds(button);
    button.style.left = `${Math.round(bounds.left + bounds.width * position.x)}px`;
    button.style.top = `${Math.round(bounds.top + bounds.height * position.y)}px`;
    button.style.right = 'auto';
    button.style.bottom = 'auto';
}

function scheduleFloatingButtonPosition() {
    if (floatingPositionFrame) return;
    const schedule = globalThis.requestAnimationFrame || (callback => globalThis.setTimeout(callback, 16));
    floatingPositionFrame = schedule(() => {
        floatingPositionFrame = 0;
        applyFloatingButtonPosition();
    });
}

function saveFloatingButtonPosition(button) {
    const bounds = floatingBounds(button);
    const rect = button.getBoundingClientRect();
    currentFloatingSettings().position = {
        x: bounds.width ? clampNumber((rect.left - bounds.left) / bounds.width, 0, 1, 1) : 0,
        y: bounds.height ? clampNumber((rect.top - bounds.top) / bounds.height, 0, 1, 0.8) : 0,
    };
    commitSettings();
}

function bindFloatingButton() {
    const button = document.getElementById('ccm-mini');
    if (!button) return;
    if (button.dataset.ccmPointerBound !== 'true') {
        button.dataset.ccmPointerBound = 'true';
        let drag = null;
        let suppressClickUntil = 0;

        button.addEventListener('pointerdown', event => {
            if (event.button !== undefined && event.button !== 0) return;
            const rect = button.getBoundingClientRect();
            drag = {
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                left: rect.left,
                top: rect.top,
                bounds: floatingBounds(button),
                moved: false,
            };
            button.setPointerCapture?.(event.pointerId);
        });

        button.addEventListener('pointermove', event => {
            if (!drag || event.pointerId !== drag.pointerId) return;
            const deltaX = event.clientX - drag.startX;
            const deltaY = event.clientY - drag.startY;
            if (!drag.moved && Math.hypot(deltaX, deltaY) < 6) return;
            drag.moved = true;
            const bounds = drag.bounds;
            button.style.left = `${clampNumber(drag.left + deltaX, bounds.left, bounds.left + bounds.width, bounds.left)}px`;
            button.style.top = `${clampNumber(drag.top + deltaY, bounds.top, bounds.top + bounds.height, bounds.top)}px`;
            button.style.right = 'auto';
            button.style.bottom = 'auto';
            event.preventDefault();
        });

        button.addEventListener('pointerup', event => {
            if (!drag || event.pointerId !== drag.pointerId) return;
            button.releasePointerCapture?.(event.pointerId);
            if (drag.moved) {
                saveFloatingButtonPosition(button);
                suppressClickUntil = Date.now() + 500;
            }
            drag = null;
        });

        button.addEventListener('pointercancel', event => {
            if (!drag || event.pointerId !== drag.pointerId) return;
            drag = null;
            applyFloatingButtonPosition();
        });

        button.addEventListener('click', event => {
            if (Date.now() < suppressClickUntil) {
                event.preventDefault();
                event.stopPropagation();
                return;
            }
            showPanel();
        });
    }

    $(globalThis).on('resize.characterChemistryManager', scheduleFloatingButtonPosition);
    globalThis.visualViewport?.removeEventListener('resize', scheduleFloatingButtonPosition);
    globalThis.visualViewport?.removeEventListener('scroll', scheduleFloatingButtonPosition);
    globalThis.visualViewport?.addEventListener('resize', scheduleFloatingButtonPosition, { passive: true });
    globalThis.visualViewport?.addEventListener('scroll', scheduleFloatingButtonPosition, { passive: true });
}

function panelHtml() {
    return `
        <div id="ccm-panel" class="ccm-panel" aria-label="Character Chemistry">
            <header class="ccm-header">
                <h3 class="ccm-brand"><i class="fa-solid fa-flask"></i><span>Character Chemistry</span><small id="ccm-count"></small></h3>
            </header>
            <nav class="ccm-nav" aria-label="Разделы">
                <button class="menu_button" data-view="chat">Текущий чат</button><button class="menu_button" data-view="presets">Персонажи</button><button class="menu_button" data-view="constructor">Общие промпты</button>
            </nav>
            <main id="ccm-content" class="ccm-content"></main>
        </div>`;
}

function shellHtml() {
    return `<button id="ccm-mini" type="button" class="menu_button ccm-mini" aria-label="Открыть Character Chemistry" title="Character Chemistry"><i class="fa-solid fa-flask"></i><small class="ccm-badge" aria-hidden="true"></small></button>`;
}

function settingsHtml() {
    return `
        <div id="ccm-extension-settings" class="ccm-extension-settings"><div class="inline-drawer">
            <div class="inline-drawer-toggle inline-drawer-header"><b><i class="fa-solid fa-flask"></i> Character Chemistry</b><div class="inline-drawer-icon fa-solid fa-circle-chevron-down down"></div></div>
            <div class="inline-drawer-content"><div class="ccm-settings-body">
                <label class="checkbox_label"><input id="ccm-master-enabled" type="checkbox"><span>Включить инъекции промптов</span></label>
                <label class="checkbox_label"><input id="ccm-auto-enabled" type="checkbox"><span>Автоматически определять настроение</span></label>
                <label class="checkbox_label"><input id="ccm-show-indicators" type="checkbox"><span>Показывать смену режима под постами</span></label>
                <details class="ccm-auto-settings"><summary>Промпт автоопределения</summary>
                    <textarea id="ccm-auto-prompt" class="text_pole" rows="8" aria-label="Промпт автоопределения"></textarea>
                    <small>Отправляется с обычным запросом. Список алиасов и формат метки добавляются автоматически.</small>
                    <button class="menu_button" data-action="reset-auto-prompt">Восстановить по умолчанию</button>
                </details>
                <label class="checkbox_label"><input id="ccm-show-floating" type="checkbox"><span>Показывать плавающую кнопку на этом устройстве</span></label>
                <small>Версия 2.6.2 · Пресеты хранятся в настройках SillyTavern, а выбранные персонажи и режимы — в файле текущего чата.</small>
                <div class="ccm-settings-actions">
                    <button class="menu_button menu_button_icon" data-action="open"><i class="fa-solid fa-sliders"></i><span>Открыть</span></button>
                    <button class="menu_button menu_button_icon" data-action="export"><i class="fa-solid fa-file-export"></i><span>Экспорт</span></button>
                    <button class="menu_button menu_button_icon" data-action="import"><i class="fa-solid fa-file-import"></i><span>Импорт</span></button>
                    <input id="ccm-import-file" type="file" accept="application/json,.json" hidden>
                </div>
            </div></div>
        </div></div>`;
}

function emptyHtml(title, text) {
    return `<p class="ccm-empty"><strong>${escapeHtml(title)}</strong><br><small>${escapeHtml(text)}</small></p>`;
}

function modeSwitchHtml(assignment) {
    const c=findCharacter(assignment.characterId);
    return `<div class="ccm-mode-switch ccm-wheel-strip" data-scroll-key="chat-${escapeHtml(assignment.characterId)}" role="group" aria-label="Режим персонажа">
        ${['off',...availableModes(c)].map(mode=>`<button class="menu_button ${effectiveMode(assignment)===mode?'active':''}" data-action="set-mode" data-character-id="${escapeHtml(assignment.characterId)}" data-mode="${mode}">${escapeHtml(modeLabel(c,mode))}</button>`).join('')}
    </div>`;
}

function assignmentName(assignment, character) {
    return assignment.displayName || character.name;
}

function limitText(limit) {
    return limit === null ? 'без лимита' : `до ${limit} за запрос`;
}

function limitField(id, limit) {
    return `<div class="ccm-limit"><div class="ccm-heading-line"><label for="${id}"><strong>Максимум промптов за ход</strong></label>${helpButton('Лимит промптов','Ограничение на один запрос, независимо от числа сработавших промптов. 0 — не отправлять промпты; автоопределение режима продолжает работать.')}</div><div class="ccm-limit-row"><input class="text_pole" id="${id}" type="number" min="0" max="999" step="1" value="${limit ?? ''}" placeholder="Без лимита"><label class="checkbox_label"><input type="checkbox" data-limit-unlimited="${id}" ${limit === null ? 'checked' : ''}><span>Без лимита</span></label></div></div>`;
}

function injectionStatusHtml(assignments) {
    if (!settings.enabled) return '<section class="ccm-injection-status settingsSectionWrap"><strong>Инжекты выключены</strong><small>Включи их в настройках расширения.</small></section>';
    const rows = [];
    for (const a of assignments) {
        const c = findCharacter(a.characterId);
        if (!c || effectiveMode(a)==='off') continue;
        const count = cappedCount(promptCount(c, a.mode), c.maxInjectsPerTurn);
        rows.push(`<small>${escapeHtml(assignmentName(a,c))} · ${escapeHtml(modeLabel(c,a.mode))} · ${count ? 'до ' + count + ' за запрос' : 'нет доступных промптов'}</small>`);
    }
    if (settings.constructor.enabled) {
        const count = cappedCount(settings.constructor.prompts.filter(p => p.enabled && p.text.trim()).length, settings.constructor.maxInjectsPerTurn);
        rows.push(`<small>Общие промпты · ${count ? 'до ' + count + ' за запрос' : 'нет доступных промптов'}</small>`);
    }
    const last = lastInjection?.key === chatStorageKey(getContext()) ? lastInjection : null;
    return `<section class="ccm-injection-status settingsSectionWrap"><strong>Активные инструкции</strong>${rows.join('') || '<small>Сейчас нет активных инструкций. Auto/Off ожидает смены режима.</small>'} ${last ? `<details><summary>Последний запрос · ${last.items.length} промпт(ов)</summary><div class="ccm-stack">${last.items.map(p => `<small>${escapeHtml(p.owner)} · ${escapeHtml(p.label)} · ${p.strength}/10</small>`).join('') || '<small>Ни один промпт не отправлен.</small>'}</div></details>` : ''}</section>`;
}

function assignmentStatusText(assignment, character) {
    const mode = escapeHtml(modeLabel(character,effectiveMode(assignment)));
    const auto = assignment.auto && settings.autoEnabled ? 'Auto' : 'Вручную';
    if (!assignment.enabled) return `${auto} · Off`;
    if (!settings.enabled) return `${mode} · инжекты выключены`;
    const count = promptCount(character, assignment.mode);
    return `${auto} · ${mode} · ${count} доступно · ${limitText(character.maxInjectsPerTurn)}`;
}

function pickerHtml(available) {
    return `<div class="ccm-picker-backdrop" data-action="close-picker"></div><section class="ccm-picker settingsSectionWrap" role="dialog" aria-modal="true" aria-label="Добавить персонажа в чат"><div class="ccm-section-head"><h3>Добавить персонажа</h3><button class="menu_button" data-action="close-picker" aria-label="Закрыть"><i class="fa-solid fa-xmark"></i></button></div><small>Выбери готовый пресет — он сразу появится в этом чате.</small><input type="search" class="text_pole" id="ccm-picker-search" aria-label="Поиск пресетов" placeholder="Поиск по имени или алиасу"><div class="ccm-picker-list">${available.map(c => `<button class="menu_button ccm-preset-row" data-action="attach" data-character-id="${escapeHtml(c.id)}" data-search="${escapeHtml((c.name+' '+c.alias+' '+characterTags(c).map(t=>t.name).join(' ')).toLocaleLowerCase())}">${avatarHtml(c,'ccm-avatar-small')}<div><strong>${escapeHtml(c.name)}</strong><small>${availableModes(c).reduce((n,m)=>n+promptCount(c,m),0)} промптов · ${limitText(c.maxInjectsPerTurn)}</small>${characterTagsHtml(c)}</div><i class="fa-solid fa-plus"></i></button>`).join('') || '<small>Нет свободных пресетов. Создай новый или импортируй файл.</small>'}</div><button class="menu_button ccm-wide" data-action="create-for-chat"><i class="fa-solid fa-plus"></i> Создать новый пресет</button><button class="menu_button ccm-wide" data-action="import-for-chat"><i class="fa-solid fa-file-import"></i> Импортировать пресет из файла</button></section>`;
}

function renderChatView() {
    const chatState = getChatState(true);
    if (!chatState) return emptyHtml('Открой чат', 'Привязки персонажей появятся после открытия обычного или группового чата.');
    const assignments = chatState.assignments.filter(item => findCharacter(item.characterId));
    const assignedIds = new Set(assignments.map(item => item.characterId));
    const available = settings.characters.filter(character => !assignedIds.has(character.id));
    const cards = assignments.map(assignment => {
        const character = findCharacter(assignment.characterId), name = assignmentName(assignment, character);
        return `<article class="ccm-chat-card settingsSectionWrap">
            <div class="ccm-character-line">${avatarHtml(character, 'ccm-avatar-small')}<div class="ccm-character-toggle"><strong title="${escapeHtml(name)}">${escapeHtml(name)}</strong><small>Пресет: ${escapeHtml(character.name)}</small></div><button class="menu_button fa-fw" data-action="rename-assignment" data-character-id="${escapeHtml(character.id)}" aria-label="Переименовать в этом чате" title="Переименовать в этом чате"><i class="fa-solid fa-pencil"></i></button><button class="menu_button fa-fw" data-action="detach" data-character-id="${escapeHtml(character.id)}" aria-label="Убрать из чата" title="Убрать из чата"><i class="fa-solid fa-xmark"></i></button></div>
            <label class="checkbox_label"><input type="checkbox" data-action="toggle-character" data-character-id="${escapeHtml(character.id)}" ${assignment.auto ? 'checked' : ''}><span>Auto — автоматический режим</span></label>
            ${modeSwitchHtml(assignment)}
            <div class="ccm-card-foot"><small>${assignmentStatusText(assignment, character)}</small></div>
        </article>`;
    }).join('');
    return `<section class="ccm-section-head"><div><small>Текущий чат</small><h3>${escapeHtml(currentChatName())}</h3></div>${helpButton('Текущий чат','Добавляй пресеты персонажей, чтобы их инструкции влияли на генерацию в этом чате. Auto разрешает модели менять режим. Ручной выбор фиксирует режим; Off отключает индивидуальные инъекции.')}</section>
        ${injectionStatusHtml(assignments)}
        <div class="ccm-stack">${cards || emptyHtml('Нет прикреплённых персонажей', 'Нажми плюс, чтобы выбрать готовый пресет или создать новый.')}</div>
        <button class="menu_button ccm-wide ccm-add-tile" data-action="open-picker"><i class="fa-solid fa-plus"></i><strong>Добавить персонажа</strong><small>Выбрать пресет или создать новый</small></button>
        <input id="ccm-chat-import-file" type="file" accept="application/json,.json" hidden>
        ${pickerOpen ? pickerHtml(available) : ''}`;
}

function helpButton(title, text) {
    return `<button type="button" class="menu_button ccm-help-button" data-action="help" data-help-title="${escapeHtml(title)}" data-help-text="${escapeHtml(text)}" aria-label="Справка: ${escapeHtml(title)}" title="${escapeHtml(title)}"><i class="fa-solid fa-circle-question" aria-hidden="true"></i></button>`;
}
function avatarHtml(character, extra = '') {
    const avatar = character.avatar;
    return `<span class="ccm-avatar ${extra}" aria-hidden="true">${avatar ? `<img src="${avatar}" alt="" loading="lazy" decoding="async" draggable="false">` : '<i class="fa-solid fa-user"></i>'}</span>`;
}
function tagPill(tag) {
    return `<span class="ccm-tag-pill" style="--ccm-tag-color:${normalizeTagColor(tag.color)}" title="${escapeHtml(tag.name)}"><i class="ccm-tag-dot" aria-hidden="true"></i>${escapeHtml(tag.name)}</span>`;
}
function characterTags(character) {
    const ids = new Set(character.tagIds);
    return settings.tags.filter(t => ids.has(t.id));
}
function characterTagsHtml(character) {
    const tags = characterTags(character);
    return tags.length ? `<div class="ccm-card-tags ccm-wheel-strip" data-scroll-key="tags-${escapeHtml(character.id)}">${tags.map(tagPill).join('')}</div>` : '';
}
function modeStatsHtml(character) {
    return `<div class="ccm-mode-stats ccm-wheel-strip" data-scroll-key="stats-${escapeHtml(character.id)}">${availableModes(character).map(mode=>`<span class="ccm-mode-stat" title="${escapeHtml(modeLabel(character,mode))}: ${promptList(character,mode).length} всего, ${promptCount(character,mode)} включено с текстом"><i class="fa-solid ${modeIcon(character,mode)}" aria-hidden="true"></i><span>${escapeHtml(modeLabel(character,mode))}</span><b>${promptList(character,mode).length}</b></span>`).join('')}</div>`;
}

function tagButton(tag, action, attrs, active, suffix = '') {
    return `<button type="button" class="ccm-chip ${active?'ccm-chip-selected':''}" data-action="${action}" ${attrs} aria-pressed="${active}" style="--ccm-tag-color:${normalizeTagColor(tag.color)}"><i class="ccm-tag-dot" aria-hidden="true"></i><span class="ccm-chip-text">${escapeHtml(tag.name)}</span>${suffix}</button>`;
}
function libraryTagsHtml() {
    const counts=new Map(settings.tags.map(t=>[t.id,0]));
    for(const c of settings.characters)for(const id of c.tagIds)if(counts.has(id))counts.set(id,counts.get(id)+1);
    if(libraryTag&&!counts.has(libraryTag))libraryTag=null;
    const chips=settings.tags.map(t=>tagButton(t,tagEditMode?'edit-tag':'filter-tag',`data-tag-id="${escapeHtml(t.id)}" title="${escapeHtml((tagEditMode?'Редактировать: ':'Фильтр: ')+t.name)}"`,libraryTag===t.id,`<b class="ccm-chip-count">${counts.get(t.id)}</b>${tagEditMode?'<i class="fa-solid fa-pencil"></i>':''}`)).join('');
    return `<section class="ccm-box ccm-tag-bar"><div class="ccm-chip-scroll ccm-wheel-strip" data-scroll-key="library-tags"><button type="button" class="ccm-chip ccm-chip-all ${!libraryTag?'ccm-chip-selected':''}" data-action="filter-tag" data-tag-id="" aria-pressed="${!libraryTag}"><span class="ccm-chip-text">Все</span><b class="ccm-chip-count">${settings.characters.length}</b></button>${chips}</div><button class="menu_button ccm-icon-action" data-action="toggle-tag-edit" title="Редактировать теги" aria-label="Редактировать теги" aria-pressed="${tagEditMode}"><i class="fa-solid ${tagEditMode?'fa-check':'fa-pencil'}"></i></button><button class="menu_button ccm-icon-action" data-action="new-tag" title="Создать тег" aria-label="Создать тег"><i class="fa-solid fa-plus"></i></button></section>`;
}

function characterTagEditorHtml(character) {
    const selected = characterTags(character);
    const assigned = selected.map(t=>tagButton(t,'toggle-character-tag',`data-tag-id="${escapeHtml(t.id)}" data-character-id="${escapeHtml(character.id)}" title="Убрать тег ${escapeHtml(t.name)}"`,true,'<i class="fa-solid fa-xmark" aria-hidden="true"></i>')).join('');
    const unassigned = settings.tags.filter(t=>!character.tagIds.includes(t.id));
    return `<div class="ccm-profile-tags"><div class="ccm-wheel-strip ccm-hero-tags" data-scroll-key="hero-tags">${assigned}</div><details class="ccm-tag-chooser"><summary class="ccm-chip ccm-chip-add" title="Добавить тег" aria-label="Добавить тег"><i class="fa-solid fa-plus"></i></summary><div class="ccm-tag-chooser-content"><strong>Добавить тег</strong><div class="ccm-chip-wrap">${unassigned.map(t=>tagButton(t,'toggle-character-tag',`data-tag-id="${escapeHtml(t.id)}" data-character-id="${escapeHtml(character.id)}"`,false)).join('') || '<small>Все теги добавлены</small>'}</div><button class="menu_button ccm-compact-button" data-action="new-tag" data-character-id="${escapeHtml(character.id)}"><i class="fa-solid fa-plus"></i> Создать тег</button></div></details></div>`;
}
function renderPresetList() {
    if (libraryTag && !settings.tags.some(t=>t.id===libraryTag)) libraryTag=null;
    const visible = libraryTag ? settings.characters.filter(c => c.tagIds.includes(libraryTag)) : settings.characters;
    const rows = visible.map(character => {
        const searchable = (character.name+' '+character.alias+' '+characterTags(character).map(t=>t.name).join(' ')).toLocaleLowerCase();
        return `<button type="button" class="menu_button ccm-library-card ccm-library-v2" data-action="edit-character" data-character-id="${escapeHtml(character.id)}" data-library-search="${escapeHtml(searchable)}" ${searchable.includes(librarySearch.trim().toLocaleLowerCase())?'':'hidden'}>
            ${avatarHtml(character,'ccm-library-avatar')}
            <div class="ccm-library-info"><strong class="ccm-library-name" title="${escapeHtml(character.name)}">${escapeHtml(character.name)}</strong>${characterTagsHtml(character)}${modeStatsHtml(character)}<small class="ccm-library-limit"><i class="fa-solid fa-sliders" aria-hidden="true"></i> ${limitText(character.maxInjectsPerTurn)}</small></div>
            <i class="fa-solid fa-chevron-right ccm-library-arrow" aria-hidden="true"></i>
        </button>`;
    }).join('');
    return `<section class="ccm-library-heading"><div class="ccm-heading-line"><h2>Библиотека персонажей</h2>${helpButton('Библиотека персонажей','Пресеты доступны во всех чатах. Изменения применяются везде, где пресет прикреплён. Счётчики показывают общее количество промптов в каждом режиме.')}</div><div class="ccm-head-actions"><button class="menu_button menu_button_icon" data-action="import-profile"><i class="fa-solid fa-file-import"></i><span>Импорт</span></button><button class="menu_button menu_button_icon" data-action="add-character"><i class="fa-solid fa-plus"></i><span>Создать пресет</span></button><button class="menu_button ccm-icon-action" data-action="manage-global-modes" title="Глобальные режимы" aria-label="Глобальные режимы"><i class="fa-solid fa-layer-group"></i></button><input id="ccm-profile-import-file" type="file" accept="application/json,.json" hidden></div></section>
        ${libraryTagsHtml()}
        <label class="ccm-library-search"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input id="ccm-library-search" class="text_pole" type="search" aria-label="Поиск в библиотеке" placeholder="Поиск в библиотеке..." value="${escapeHtml(librarySearch)}"></label>
        <div class="ccm-stack ccm-library-list">${rows || (libraryTag?emptyHtml('Нет пресетов с этим тегом','Выбери другой тег или назначь этот тег персонажу.'):emptyHtml('Библиотека пуста','Создай персонажа и заполни хотя бы один режим.'))}</div><div id="ccm-library-no-results" ${visible.length && !visible.some(c=>(c.name+' '+c.alias+' '+characterTags(c).map(t=>t.name).join(' ')).toLocaleLowerCase().includes(librarySearch.trim().toLocaleLowerCase()))?'':'hidden'}>${emptyHtml('Ничего не найдено','Попробуй другое имя или тег.')}</div>`;
}

function promptRowHtml(prompt, scope) {
    const preview = prompt.text.trim() || 'Нажми на название, чтобы заполнить промпт';
    const strength = clampNumber(prompt.strength, 1, 10, 5);
    const chance = clampNumber(prompt.chance, 0, 100, 70);
    const meter = (label, value, max, suffix, kind) => `<span class="ccm-prompt-meter ccm-meter-${kind}" style="--ccm-meter-fill:${value/max*100}%"><span class="ccm-meter-label">${label} <b>${value}${suffix}</b></span></span>`;
    return `<article class="ccm-prompt-row settingsSectionWrap ${prompt.enabled ? '' : 'disabled'}" data-prompt-id="${escapeHtml(prompt.id)}" data-scope="${escapeHtml(scope)}">
        <label class="checkbox_label ccm-prompt-toggle" title="Включить или выключить"><input type="checkbox" data-field="enabled" aria-label="Активен" ${prompt.enabled ? 'checked' : ''}></label>
        <div class="ccm-prompt-summary">
            <button type="button" class="ccm-prompt-title" data-action="edit-prompt" title="Редактировать промпт"><strong>${escapeHtml(prompt.label || 'Без названия')}</strong><i class="fa-solid fa-pencil" aria-hidden="true"></i></button>
            <div class="ccm-prompt-preview" tabindex="0" role="region" aria-label="Текст промпта" data-scroll-key="preview-${escapeHtml(scope)}-${escapeHtml(prompt.id)}">${escapeHtml(preview)}</div>
            <button type="button" class="ccm-prompt-meters" data-action="edit-prompt" aria-label="Редактировать: сила ${strength} из 10, шанс ${chance} процентов">${meter('Сила',strength,10,'/10','strength')}${meter('Шанс',chance,100,'%','chance')}</button>
        </div>
        <button class="menu_button fa-fw" data-action="delete-prompt" aria-label="Удалить" title="Удалить"><i class="fa-solid fa-trash"></i></button>
    </article>`;
}

function renderCharacterEditor(character) {
    const ids=availableModes(character);
    const mode=ids.includes(ui.editMode)?ui.editMode:ids[0]; ui.editMode=mode;
    const prompts=promptList(character,mode);
    const shown = prompts.slice(0, ui.promptOffset);
    const more = shown.length < prompts.length ? `<button class="menu_button ccm-wide" data-action="load-more-prompts" data-scope="character">Показать ещё ${Math.min(PROMPTS_MORE, prompts.length - shown.length)}</button>` : '';
    const cid = escapeHtml(character.id);
    return `<div class="ccm-editor-layout">
    <section class="ccm-editor-toolbar"><button class="menu_button ccm-icon-action" data-action="back-presets" aria-label="Назад" title="Назад"><i class="fa-solid fa-arrow-left"></i></button><h2>Редактор пресета</h2><button class="menu_button ccm-icon-action" data-action="export-profile" data-character-id="${cid}" aria-label="Экспортировать профиль" title="Экспорт профиля"><i class="fa-solid fa-file-export"></i></button><button class="menu_button ccm-icon-action" data-action="delete-character" data-character-id="${cid}" aria-label="Удалить персонажа" title="Удалить персонажа"><i class="fa-solid fa-trash"></i></button></section>
    <section class="ccm-box ccm-profile-hero">
        <div class="ccm-hero-avatar">${avatarHtml(character,'ccm-avatar-large')}<button class="menu_button ccm-icon-action ccm-avatar-edit-button" data-action="open-preset-settings" title="Изменить аватар" aria-label="Изменить аватар"><i class="fa-solid fa-pencil"></i></button></div>
        <div class="ccm-hero-info"><div class="ccm-hero-title"><h2 id="ccm-hero-name">${escapeHtml(character.name)}</h2><button class="menu_button ccm-icon-action" data-action="rename-preset" aria-label="Переименовать пресет" title="Переименовать пресет"><i class="fa-solid fa-pencil"></i></button></div>${characterTagEditorHtml(character)}</div><button class="menu_button ccm-icon-action ccm-hero-gear" data-action="toggle-preset-settings" title="Настройки пресета" aria-label="Настройки пресета" aria-expanded="${presetSettingsOpen===character.id}"><i class="fa-solid fa-gear"></i></button>
    <details class="ccm-preset-settings ccm-hero-settings" id="ccm-preset-settings" data-character-id="${cid}" ${presetSettingsOpen===character.id?'open':''}>
        <summary hidden>Настройки</summary>
        <div class="ccm-settings-inner">
            <section class="ccm-settings-group"><div class="ccm-box-heading"><i class="fa-solid fa-image" aria-hidden="true"></i><h3>Аватар пресета</h3>${helpButton('Аватар пресета','Изображение видно в библиотеке, выборе пресетов и текущем чате. Оно обрезается в квадрат до 128 пикселей. Внешняя ссылка должна разрешать загрузку изображения браузером.')}</div><div class="ccm-avatar-source-grid"><button class="menu_button ccm-compact-button" data-action="upload-avatar" data-character-id="${cid}"><i class="fa-solid fa-folder-open"></i><span>Из файла</span></button><button class="menu_button ccm-compact-button" data-action="paste-avatar" data-character-id="${cid}"><i class="fa-solid fa-clipboard"></i><span>Из буфера</span></button><button class="menu_button ccm-compact-button" data-action="link-avatar" data-character-id="${cid}"><i class="fa-solid fa-link"></i><span>По ссылке</span></button>${character.avatar?`<button class="menu_button ccm-icon-action" data-action="remove-avatar" data-character-id="${cid}" title="Убрать аватар" aria-label="Убрать аватар"><i class="fa-solid fa-trash"></i></button>`:''}</div><input id="ccm-avatar-file" data-character-id="${cid}" type="file" accept="image/jpeg,image/png,image/webp,image/gif" hidden></section>
            <section class="ccm-settings-group"><div class="ccm-box-heading"><i class="fa-solid fa-id-card" aria-hidden="true"></i><h3>Основная информация</h3></div><label class="ccm-name-field" for="ccm-character-name"><small>Имя персонажа</small><input class="text_pole" id="ccm-character-name" maxlength="120" value="${escapeHtml(character.name)}"></label><div class="ccm-heading-line"><label for="ccm-character-alias">Алиас для модели</label>${helpButton('Алиас для модели','Уникальный идентификатор для смены режима. Латиница, цифры, дефис и подчёркивание. Создаётся автоматически.')}</div><input class="text_pole" id="ccm-character-alias" maxlength="40" value="${escapeHtml(character.alias)}"></section>
            <section class="ccm-settings-group"><div class="ccm-box-heading"><i class="fa-solid fa-sliders" aria-hidden="true"></i><h3>Настройки инжектов</h3></div>${limitField('ccm-character-limit', character.maxInjectsPerTurn)}</section>
        </div>
    </details></section>
    <section class="ccm-box ccm-modes-box ccm-prompts-box ccm-mode-workspace"><div class="ccm-box-heading"><i class="fa-solid fa-layer-group"></i><h3>Режимы поведения</h3>${helpButton('Режимы поведения','Выбери режим, чтобы переключить список промптов. Шестерёнка меняет условия режима, плюс создаёт новый.')}<button class="menu_button ccm-icon-action" data-action="edit-mode-definition" data-mode="${mode}" title="Настроить выбранный режим" aria-label="Настроить выбранный режим"><i class="fa-solid fa-gear"></i></button><button class="menu_button ccm-icon-action" data-action="new-mode-definition" title="Создать режим" aria-label="Создать режим"><i class="fa-solid fa-plus"></i></button></div>
    <div class="ccm-mode-tabs ccm-wheel-strip ccm-mode-strip" data-scroll-key="edit-modes-${cid}">${ids.map(item=>`<button class="menu_button ccm-mode-tab ${item===mode?'active':''}" data-action="edit-mode" data-mode="${item}" aria-pressed="${item===mode}"><i class="fa-solid ${modeIcon(character,item)}"></i><span>${escapeHtml(modeLabel(character,item))}</span><b class="ccm-mode-count">${promptList(character,item).length}</b>${character.localModes?.[item]?'<i class="fa-solid fa-sliders ccm-local-mode" title="Индивидуальные настройки"></i>':''}</button>`).join('')}</div>
    <div class="ccm-mode-content"><div class="ccm-box-heading"><h3>Промпты · ${escapeHtml(modeLabel(character,mode))}</h3><b class="ccm-mode-count">${prompts.length}</b></div><div class="ccm-stack ccm-mode-prompt-scroll" data-scroll-key="prompts-${cid}-${mode}">${shown.map(prompt=>promptRowHtml(prompt,`character:${character.id}:${mode}`)).join('') || emptyHtml(`В ${modeLabel(character,mode)} пока пусто`,'Добавь конкретное поведение или правило для этого режима.')}${more}</div><button class="menu_button ccm-wide ccm-add-prompt-button" data-action="add-prompt"><i class="fa-solid fa-plus"></i> Добавить промпт</button></div></section>
    </div>`;
}

function renderPresetsView() {
    const character = ui.editCharacterId ? findCharacter(ui.editCharacterId) : null;
    if (character) return renderCharacterEditor(character);
    if (ui.editCharacterId) ui.editCharacterId = null;
    return renderPresetList();
}

function renderConstructorView() {
    const prompts = settings.constructor.prompts;
    const shown = prompts.slice(0, ui.constructorOffset);
    const more = shown.length < prompts.length ? `<button class="menu_button ccm-wide" data-action="load-more-prompts" data-scope="constructor">Показать ещё ${Math.min(PROMPTS_MORE, prompts.length - shown.length)}</button>` : '';
    return `<div class="ccm-editor-layout"><section class="ccm-library-heading"><div class="ccm-heading-line"><h2>Общие промпты</h2>${helpButton('Общие промпты','Эти инструкции действуют во всех чатах, даже без прикреплённых персонажей и в режиме Off. У каждого промпта есть собственный шанс, а у всего раздела — общий лимит.')}</div></section>
        <section class="ccm-box"><div class="ccm-box-heading"><i class="fa-solid fa-gear"></i><h3>Настройки</h3><label class="checkbox_label"><input id="ccm-constructor-enabled" type="checkbox" ${settings.constructor.enabled?'checked':''}><span>Включён</span></label></div>${limitField('ccm-global-limit',settings.constructor.maxInjectsPerTurn)}</section>
        <section class="ccm-box"><div class="ccm-box-heading"><i class="fa-solid fa-book"></i><h3>Готовые заготовки</h3></div><select class="text_pole" id="ccm-starter-select"><option value="">Выбрать заготовку…</option>${STARTER_PROMPTS.map(item=>`<option value="${escapeHtml(item.id)}">${escapeHtml(item.label)}</option>`).join('')}</select></section>
        <section class="ccm-box ccm-prompts-box"><div class="ccm-box-heading"><i class="fa-solid fa-list"></i><h3>Общие инструкции</h3><b class="ccm-mode-count">${prompts.length}</b></div><div class="ccm-stack">${shown.map(prompt=>promptRowHtml(prompt,'constructor')).join('') || emptyHtml('Пока нет общих промптов','Добавь свой промпт или выбери заготовку выше.')}</div>${more}<button class="menu_button ccm-wide ccm-add-prompt-button" data-action="add-constructor-prompt"><i class="fa-solid fa-plus"></i> Добавить общий промпт</button></section></div>`;
}

function render() {
    if (!settings) return;
    const count = activeAssignmentCount();
    const floating = currentFloatingSettings();
    $('#ccm-count').text(count || '');
    $('#ccm-mini .ccm-badge').text(count || '');
    $('#ccm-mini').toggleClass('active', count > 0).toggleClass('ccm-hidden', !floating.visible)
        .attr('aria-label', count ? `Открыть Character Chemistry · активных персонажей: ${count}` : 'Открыть Character Chemistry');
    $('#ccm-master-enabled').prop('checked', settings.enabled);
    $('#ccm-auto-enabled').prop('checked', settings.autoEnabled);
    $('#ccm-show-indicators').prop('checked', settings.showIndicators);
    const autoField = document.getElementById('ccm-auto-prompt');
    if (autoField && autoField !== document.activeElement && autoField.value !== settings.autoPrompt) autoField.value = settings.autoPrompt;
    $('#ccm-show-floating').prop('checked', floating.visible);
    const content = document.getElementById('ccm-content');
    if (!content) {
        if (floating.visible) scheduleFloatingButtonPosition();
        return;
    }
    $('.ccm-nav [data-view]').removeClass('active').filter(`[data-view="${ui.view}"]`).addClass('active');
    const previousDisclosure = document.getElementById('ccm-preset-settings');
    if (previousDisclosure && ui.view === 'presets' && previousDisclosure.dataset.characterId === ui.editCharacterId) presetSettingsOpen = previousDisclosure.open ? ui.editCharacterId : null;
    const html = ui.view === 'presets' ? renderPresetsView() : ui.view === 'constructor' ? renderConstructorView() : renderChatView();
    const savedScroll=new Map([...content.querySelectorAll('[data-scroll-key]')].map(e=>[e.dataset.scrollKey,e.matches('.ccm-mode-prompt-scroll,.ccm-prompt-preview')?e.scrollTop:e.scrollLeft]));
    content.innerHTML = html;
    bindHorizontalStrips(content,savedScroll);
    const disclosure = document.getElementById('ccm-preset-settings');
    if (disclosure) { const id = ui.editCharacterId; disclosure.addEventListener('toggle', () => { if (disclosure.isConnected && ui.editCharacterId===id) presetSettingsOpen = disclosure.open ? id : null; }); }
    if (pickerOpen && ui.view === 'chat') document.getElementById('ccm-picker-search')?.focus();
    if (floating.visible) scheduleFloatingButtonPosition();
}

function showPanel() {
    if (managerPopup) return;
    managerPopup = new Popup(panelHtml(), POPUP_TYPE.DISPLAY, '', {
        leftAlign: true,
        allowVerticalScrolling: false,
        onOpen: () => render(),
        onClose: () => { flushCharacterNameSave(); pickerOpen = false; managerPopup = null; },
    });
    void managerPopup.show();
}

function findPromptFromCard(card) {
    const id = card.dataset.promptId;
    const scope = card.dataset.scope;
    if (scope === 'constructor') return settings.constructor.prompts.find(prompt => prompt.id === id);
    const [, characterId, mode] = scope.split(':');
    return findCharacter(characterId)?.modes?.[mode]?.find(prompt => prompt.id === id);
}

function promptListFromCard(card) {
    const scope = card.dataset.scope;
    if (scope === 'constructor') return settings.constructor.prompts;
    const [, characterId, mode] = scope.split(':');
    return findCharacter(characterId)?.modes?.[mode];
}

async function openPromptEditor(prompt, persist = true) {
    // Native ST dialog; only the layout and synchronized controls are custom.
    const id = uid('ccm-editor');
    const draft = { ...prompt };
    const field = (name, title, min, max, value, low, high) => `<div class="ccm-slider-field"><div class="ccm-slider-head"><label for="${id}-${name}-range"><strong>${title}</strong></label>${helpButton(title,name==='strength'?'Определяет выраженность инструкции в ответе, а не шанс её выбора.':'Вероятность пройти случайную проверку. Итоговый выбор учитывает лимит пресета.')}<input id="${id}-${name}-number" aria-label="${title}, число" class="text_pole" type="number" min="${min}" max="${max}" step="1" value="${value}"><small>${name === 'chance' ? '%' : '/ 10'}</small></div><input id="${id}-${name}-range" type="range" min="${min}" max="${max}" step="1" value="${value}"><div class="ccm-slider-labels"><small>${low}</small><small>${high}</small></div></div>`;
    const html = `<div id="${id}" class="ccm-prompt-editor"><h3>Редактирование промпта</h3><label class="checkbox_label"><input type="checkbox" data-field="enabled" ${draft.enabled ? 'checked' : ''}><span>Промпт включён</span></label><label>Название<input class="text_pole" data-field="label" maxlength="120" value="${escapeHtml(draft.label)}"></label><div class="ccm-heading-line"><label for="${id}-text"><strong>Инструкция для модели</strong></label>${helpButton('Инструкция для модели','Можно использовать переменные {{char}} и {{user}}.')}</div><textarea id="${id}-text" class="text_pole" data-field="text" rows="8">${escapeHtml(draft.text)}</textarea>${field('strength','Сила влияния',1,10,draft.strength,'Лёгкий подтекст','Основной акцент')}${field('chance','Шанс срабатывания',0,100,draft.chance,'Никогда','Всегда проходит проверку')}</div>`;
    const popup = new Popup(html, POPUP_TYPE.CONFIRM, '', {
        wide: true, leftAlign: true, allowVerticalScrolling: true, okButton: 'Сохранить', cancelButton: 'Отмена',
        onClosing: (p) => {
            if (p.result !== 1) return true;
            const root = document.getElementById(id);
            if (!root) return true;
            draft.label = root.querySelector('[data-field="label"]').value;
            draft.text = root.querySelector('[data-field="text"]').value;
            draft.enabled = root.querySelector('[data-field="enabled"]').checked;
            for (const [key,min,max] of [['strength',1,10],['chance',0,100]]) {
                const value = document.getElementById(id+'-'+key+'-number').value;
                if (value !== '') draft[key] = Math.round(clampNumber(value,min,max,draft[key]));
            }
            return true;
        },
        onOpen: () => {
            const root = document.getElementById(id);
            if (!root) return;
            for (const key of ['label','text','enabled']) {
                const input = root.querySelector('[data-field="' + key + '"]');
                const sync = () => { draft[key] = key === 'enabled' ? input.checked : input.value; };
                input.addEventListener('input', sync);
                input.addEventListener('change', sync);
            }
            for (const [key,min,max] of [['strength',1,10],['chance',0,100]]) {
                const range = document.getElementById(id+'-'+key+'-range');
                const number = document.getElementById(id+'-'+key+'-number');
                range.addEventListener('input', () => { draft[key] = Number(range.value); number.value = range.value; });
                number.addEventListener('input', () => {
                    if (number.value === '') return;
                    draft[key] = Math.round(clampNumber(number.value,min,max,draft[key]));
                    range.value = draft[key];
                });
                number.addEventListener('change', () => { number.value = draft[key]; range.value = draft[key]; });
            }
        },
    });
    const result = await popup.show();
    if (result !== true && result !== 1) return false;
    Object.assign(prompt, { text: draft.text, label: draft.label.trim().slice(0,120) || 'Без названия', enabled: draft.enabled, strength: draft.strength, chance: draft.chance });
    if (persist) { commitSettings(); clearInjectedPrompt(); render(); }
    return true;
}

async function createPrompt(list, defaults) {
    const prompt = normalizePrompt(defaults);
    if (!await openPromptEditor(prompt, false)) return;
    list.push(prompt);
    if (list === settings.constructor.prompts) ui.constructorOffset = Math.max(ui.constructorOffset, list.length);
    else ui.promptOffset = Math.max(ui.promptOffset, list.length);
    commitSettings();
    clearInjectedPrompt();
    render();
}

function removeCharacterEverywhere(characterId) {
    settings.characters = settings.characters.filter(character => character.id !== characterId);
    const chatState = getChatState(false);
    if (chatState) {
        chatState.assignments = chatState.assignments.filter(item => item.characterId !== characterId);
        saveChatState();
    }
}

function addCharacter() {
    returnToChat = null;
    const character = normalizeCharacter({ name: `Персонаж ${settings.characters.length + 1}`, maxInjectsPerTurn: 2 });
    character.alias = uniqueAlias(character.alias || character.name, settings.characters);
    settings.characters.push(character);
    ui.view = 'presets';
    ui.editCharacterId = character.id;
    presetSettingsOpen = character.id;
    ui.editMode = 'flirt';
    ui.promptOffset = PROMPTS_FIRST;
    commitSettings();
    clearInjectedPrompt();
    render();
    setTimeout(() => $('#ccm-character-name').trigger('focus').select(), 0);
}

function exportSettings() {
    const portable = clone(settings);
    // Chat bindings belong to the original chat files, not a library export.
    delete portable.chatStates;
    const envelope = { format: EXPORT_FORMAT, version: 1, exportedAt: new Date().toISOString(), settings: portable };
    downloadJson(envelope, `character-chemistry-${new Date().toISOString().slice(0, 10)}.json`);
    notify('Резервная копия сохранена');
}

function safeFilePart(value) {
    const clean = String(value || 'character').trim().replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ');
    return clean.slice(0, 80) || 'character';
}

function downloadJson(value, fileName) {
    const blob = new Blob([JSON.stringify(value, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement('a');
    anchor.href = url;
    anchor.download = fileName;
    document.body.append(anchor);
    anchor.click();
    anchor.remove();
    setTimeout(() => URL.revokeObjectURL(url), 0);
}

function exportProfile(characterId) {
    const character = findCharacter(characterId);
    if (!character) return notify('Профиль не найден', 'error');
    downloadJson({
        format: PROFILE_EXPORT_FORMAT,
        version: 1,
        exportedAt: new Date().toISOString(),
        profile: clone(character),
        modeDefinitions:Object.fromEntries(availableModes(character).map(id=>[id,modeDefinition(character,id)])),
        tags: clone(characterTags(character)),
    }, `${safeFilePart(character.name)}.character-chemistry.json`);
    notify(`Профиль «${character.name}» экспортирован`, 'success');
}

function uniqueImportedName(value) {
    const base = String(value || 'Импортированный персонаж').trim() || 'Импортированный персонаж';
    const names = new Set(settings.characters.map(character => character.name.toLocaleLowerCase()));
    if (!names.has(base.toLocaleLowerCase())) return base;
    let number = 1;
    let candidate = `${base} (импорт)`;
    while (names.has(candidate.toLocaleLowerCase())) {
        number += 1;
        candidate = `${base} (импорт ${number})`;
    }
    return candidate;
}

async function importProfile(file, attachKey = null) {
    if (!file) return;
    try {
        const envelope = JSON.parse(await file.text());
        if (envelope?.format !== PROFILE_EXPORT_FORMAT || envelope?.version !== 1 || !envelope.profile?.modes) {
            throw new Error('Это не профиль Character Chemistry версии 1');
        }
        const character = normalizeCharacter(envelope.profile);
        character.id = uid('character');
        character.tagIds = mergeImportedTags(character.tagIds, envelope.tags, settings.tags);
        character.name = uniqueImportedName(character.name);
        importModeDefinitions(character,envelope.modeDefinitions);
        for (const mode of Object.keys(character.modes)) {
            character.modes[mode] = character.modes[mode].map(prompt => ({ ...prompt, id: uid('prompt') }));
        }
        character.alias = uniqueAlias(character.alias || character.name, settings.characters);
        settings.characters.push(character);
        ui.view = 'presets';
        ui.editCharacterId = character.id;
        ui.editMode = 'flirt';
        ui.promptOffset = PROMPTS_FIRST;
        commitSettings();
        clearInjectedPrompt();
        render();
        if (attachKey && attachKey === chatStorageKey(getContext())) { attachCharacter(character.id, attachKey); ui.view = 'chat'; ui.editCharacterId = null; render(); }
        notify(`Профиль «${character.name}» импортирован`, 'success');
    } catch (error) {
        console.error('[Character Chemistry] Profile import failed:', error);
        notify(error.message || 'Не удалось импортировать профиль', 'error');
    }
}

async function importSettings(file) {
    if (!file) return;
    try {
        const envelope = JSON.parse(await file.text());
        if (envelope?.format !== EXPORT_FORMAT || envelope?.version !== 1 || !envelope.settings) throw new Error('Это не файл Character Chemistry версии 1');
        const chatStates = settings.chatStates;
        settings = normalizeSettings(envelope.settings);
        libraryTag = null; tagEditMode = false; librarySearch = ''; presetSettingsOpen = null;
        pendingGeneration = null;
        // Importing a character library must never erase current chats' bindings.
        settings.chatStates = chatStates;
        settings.legacyMigrated = true;
        ui = { view: 'chat', editCharacterId: null, editMode: 'flirt', promptOffset: PROMPTS_FIRST, constructorOffset: PROMPTS_FIRST };
        commitSettings();
        clearInjectedPrompt();
        render();
        notify(`Импортировано персонажей: ${settings.characters.length}`, 'success');
    } catch (error) {
        console.error('[Character Chemistry] Import failed:', error);
        notify(error.message || 'Не удалось прочитать файл', 'error');
    } finally {
        $('#ccm-import-file').val('');
    }
}

function attachCharacter(characterId, key = chatStorageKey(getContext())) {
    if (!key || key !== chatStorageKey(getContext()) || !findCharacter(characterId)) return false;
    const state = getChatState();
    if (!state) return false;
    if (!state.assignments.some(a => a.characterId === characterId)) {
        state.assignments.push({ characterId, enabled: false, mode: 'off', auto: true, displayName: '' });
        saveChatState();
    }
    pickerOpen = false;
    clearInjectedPrompt();
    return true;
}

async function createForChat() {
    const key = chatStorageKey(getContext());
    pickerOpen = false; render();
    const name = await new Popup('Имя нового пресета', POPUP_TYPE.INPUT, '', { okButton: 'Создать', cancelButton: 'Отмена' }).show();
    if (typeof name !== 'string' || !name.trim() || key !== chatStorageKey(getContext())) return;
    const character = normalizeCharacter({ name: name.trim(), maxInjectsPerTurn: 2 });
    character.alias = uniqueAlias(character.name, settings.characters);
    settings.characters.push(character);
    commitSettings();
    if (!attachCharacter(character.id, key)) return;
    returnToChat = key;
    ui.view = 'presets'; ui.editCharacterId = character.id; presetSettingsOpen = character.id; ui.editMode = 'flirt'; ui.promptOffset = PROMPTS_FIRST;
    render();
}

function mergeImportedTags(ids, incoming, target) {
    const wanted = new Set(ids), mapped = [];
    for (const tag of normalizeTags(incoming)) {
        if (!wanted.has(tag.id)) continue;
        let existing = target.find(t => t.name.toLocaleLowerCase() === tag.name.toLocaleLowerCase());
        if (!existing) { existing = { ...tag, id: uid('tag') }; target.push(existing); }
        mapped.push(existing.id);
    }
    return normalizeTagIds(mapped);
}
async function editLibraryTag(tagId = null, characterId = null) {
    const targetSettings = settings;
    const existing = tagId ? settings.tags.find(t => t.id === tagId) : null;
    if (tagId && !existing) return;
    const id = uid('ccm-tag-editor');
    const draft = { name: existing?.name || '', color: existing?.color || '#a98dbd', remove: false };
    const html = `<div id="${id}" class="ccm-prompt-editor ccm-tag-dialog"><h3>${existing?'Настроить тег':'Создать тег'}</h3><label>Название<input class="text_pole" data-tag-field="name" maxlength="48" value="${escapeHtml(draft.name)}" placeholder="Например, Modern AU"></label><label>Цвет<input type="color" data-tag-field="color" value="${draft.color}"></label><div class="ccm-heading-line"><strong>Предпросмотр</strong>${helpButton('Цвет тега','Цвет автоматически приглушается под тему SillyTavern.')}</div><div data-tag-preview>${tagPill({name:draft.name||'Пример тега',color:draft.color})}</div>${existing?'<label class="checkbox_label"><input type="checkbox" data-tag-field="remove"><span>Удалить тег из библиотеки и всех пресетов</span></label>':''}</div>`;
    const popup = new Popup(html, POPUP_TYPE.CONFIRM, '', { leftAlign:true, okButton:'Сохранить',cancelButton:'Отмена',
        onOpen: () => {
            const root = document.getElementById(id);
            if (!root) return;
            const update = () => {
                draft.name = root.querySelector('[data-tag-field="name"]').value;
                draft.color = normalizeTagColor(root.querySelector('[data-tag-field="color"]').value);
                draft.remove = !!root.querySelector('[data-tag-field="remove"]')?.checked;
                root.querySelector('[data-tag-preview]').innerHTML = tagPill({name:draft.name||'Пример тега',color:draft.color});
            };
            root.addEventListener('input',update); root.addEventListener('change',update);
        },
        onClosing: (p) => {
            if (p.result !== 1) return true;
            const root = document.getElementById(id);
            if (!root) return true;
            draft.name = root.querySelector('[data-tag-field="name"]').value.trim();
            draft.color = normalizeTagColor(root.querySelector('[data-tag-field="color"]').value);
            draft.remove = !!root.querySelector('[data-tag-field="remove"]')?.checked;
            if (draft.remove) return true;
            if (!draft.name || settings.tags.some(t=>t.id!==tagId && t.name.toLocaleLowerCase()===draft.name.toLocaleLowerCase())) {
                notify('Введи непустое уникальное название тега','warning'); return false;
            }
            return true;
        }
    });
    const result = await popup.show();
    if ((result !== true && result !== 1) || settings !== targetSettings) return;
    if (draft.remove && existing) {
        const confirmed = await Popup.show.confirm('Удалить тег?', `Тег «${escapeHtml(existing.name)}» исчезнет из библиотеки и всех пресетов. Сами пресеты не будут удалены.`,{okButton:'Удалить тег',cancelButton:'Отмена'});
        if (!confirmed || settings !== targetSettings) return;
        settings.tags = settings.tags.filter(t=>t.id!==existing.id);
        for (const c of settings.characters) c.tagIds = c.tagIds.filter(id=>id!==existing.id);
        if (libraryTag===existing.id) libraryTag=null;
    } else {
        const name = draft.name.trim().slice(0,48);
        if (!name || settings.tags.some(t=>t.id!==tagId && t.name.toLocaleLowerCase()===name.toLocaleLowerCase())) return;
        const tag = existing || {id:uid('tag'),name,color:draft.color};
        tag.name=name; tag.color=draft.color;
        if (!existing) settings.tags.push(tag);
        const c = characterId ? findCharacter(characterId) : null;
        if (c && !c.tagIds.includes(tag.id)) c.tagIds.push(tag.id);
    }
    commitSettings(); render();
}
async function makeAvatar(file) {
    if (!file || !/^image\/(?:jpeg|png|webp|gif)$/.test(file.type) || file.size > 20*1024*1024) throw Error('Выбери JPEG, PNG, WebP или GIF до 20 МБ');
    const url = URL.createObjectURL(file);
    try {
        const img = new Image();
        await new Promise((resolve,reject)=>{img.onload=resolve;img.onerror=()=>reject(Error('Не удалось открыть изображение'));img.src=url;});
        const side = Math.min(img.naturalWidth,img.naturalHeight);
        if (!side) throw Error('Изображение пустое');
        const canvas = document.createElement('canvas');
        canvas.width=canvas.height=Math.min(128,side);
        const ctx=canvas.getContext('2d');
        if (!ctx) throw Error('Не удалось обработать изображение');
        ctx.drawImage(img,(img.naturalWidth-side)/2,(img.naturalHeight-side)/2,side,side,0,0,canvas.width,canvas.height);
        let data=normalizeAvatar(canvas.toDataURL('image/webp',0.82));
        if (!data) data=normalizeAvatar(canvas.toDataURL('image/png'));
        if (!data) throw Error('Не удалось сохранить аватар');
        return data;
    } finally { URL.revokeObjectURL(url); }
}
async function saveAvatarSource(character, file, owner) {
    if (!character || !file) return;
    try {
        const data = await makeAvatar(file);
        if (settings !== owner || findCharacter(character.id)!==character) return;
        character.avatar=data; commitSettings(); render();
    } catch (error) { notify(error.message || 'Не удалось сохранить аватар','error'); }
}
async function pasteAvatar(character) {
    const owner = settings;
    if (!character) return;
    try {
        if (navigator.clipboard?.read) {
            const items = await navigator.clipboard.read();
            for (const item of items) {
                const type = item.types.find(t=>/^image\/(?:jpeg|png|webp|gif)$/.test(t));
                if (type) { await saveAvatarSource(character,await item.getType(type),owner); return; }
            }
        }
    } catch { /* Browser permission or insecure origin: use native paste event. */ }
    const id = uid('ccm-paste');
    let blob = null;
    const popup = new Popup(`<div id="${id}" class="ccm-prompt-editor"><h3>Вставить аватар</h3><p>Вставь скопированную картинку сюда (Ctrl+V / ⌘V или через меню вставки).</p><textarea class="text_pole" rows="3" aria-label="Поле для вставки изображения" placeholder="Вставь изображение"></textarea><small data-paste-status>Ожидание изображения</small></div>`,POPUP_TYPE.CONFIRM,'',{okButton:'Сохранить',cancelButton:'Отмена',onOpen:()=>{
        const root=document.getElementById(id);
        if(!root)return;
        root.addEventListener('paste',event=>{
            const item=[...(event.clipboardData?.items||[])].find(i=>i.kind==='file'&&/^image\/(?:jpeg|png|webp|gif)$/.test(i.type));
            if(!item)return;
            event.preventDefault(); blob=item.getAsFile();
            root.querySelector('[data-paste-status]').textContent=blob?'Изображение готово':'Не удалось прочитать изображение';
        });
        root.querySelector('textarea').focus();
    },onClosing:p=>{if(p.result===1&&!blob){notify('Сначала вставь изображение','warning');return false;}return true;}});
    const result=await popup.show();
    if(result===1||result===true) await saveAvatarSource(character,blob,owner);
}
async function linkAvatar(character) {
    const owner=settings;
    if(!character)return;
    const value=await new Popup('Прямая ссылка на изображение (HTTPS или HTTP)',POPUP_TYPE.INPUT,'',{okButton:'Загрузить',cancelButton:'Отмена'}).show();
    if(typeof value!=='string'||!value.trim()||settings!==owner)return;
    try {
        const url=new URL(value.trim());
        if(!['https:','http:'].includes(url.protocol)||url.username||url.password)throw Error('Нужна обычная HTTP(S)-ссылка на изображение');
        const controller=new AbortController(), timer=setTimeout(()=>controller.abort(),15000);
        let blob;
        try {
            const response=await fetch(url.href,{credentials:'omit',referrerPolicy:'no-referrer',signal:controller.signal});
            if(!response.ok)throw Error('Сайт не отдал изображение');
            const max=20*1024*1024;
            if(Number(response.headers.get('content-length'))>max)throw Error('Изображение больше 20 МБ');
            const type=(response.headers.get('content-type')||'').split(';')[0].trim();
            if(!/^image\/(?:jpeg|png|webp|gif)$/.test(type))throw Error('Ссылка должна вести непосредственно на JPEG, PNG, WebP или GIF');
            if(response.body?.getReader){
                const reader=response.body.getReader(), chunks=[];let total=0;
                try { while(true){const {done,value}=await reader.read();if(done)break;total+=value.byteLength;if(total>max){await reader.cancel();throw Error('Изображение больше 20 МБ');}chunks.push(value);} } finally {reader.releaseLock();}
                blob=new Blob(chunks,{type});
            } else blob=await response.blob();
        } finally {clearTimeout(timer);}
        await saveAvatarSource(character,blob,owner);
    } catch(error) {notify(error instanceof TypeError?'Сайт не разрешает загрузку по ссылке. Сохрани картинку или вставь из буфера.':error.message||'Не удалось загрузить изображение','error');}
}
function importModeDefinitions(character, raw) {
    const incoming=normalizeModeDefinitions(raw);
    for(const [id,def] of Object.entries(incoming)){
        if(character.localModes[id])continue;
        const global=settings.modeDefinitions[id];
        if(!global||JSON.stringify(global)!==JSON.stringify(def))character.localModes[id]=def;
    }
    // Preserve prompt lists from future or older standalone backups even if a definition is absent.
    for(const id of Object.keys(character.modes))if(!modeDefinition(character,id))character.localModes[id]=normalizeModeDefinition(id,{name:id,auto:false});
}
function finishModeChange() {
    commitSettings();
    const chat=getChatState(false);
    if(chat){
        for(const a of chat.assignments)if(!availableMode(findCharacter(a.characterId),a.mode))setAssignmentMode(a,'off');
        saveChatState();
    }
    clearInjectedPrompt();render();refreshChemistryIndicators();
}
async function editModeDefinition(character,id=null,forceGlobal=false) {
    const owner=settings, existing=id?modeDefinition(character,id):null;
    if(id&&!existing)return;
    const global=()=>id?settings.modeDefinitions[id]:null;
    const local=()=>id?character?.localModes?.[id]:null;
    const blank={name:'',icon:'fa-star',condition:'',auto:true};
    let scope=forceGlobal||!character?'global':'local';
    const initial=existing||blank;
    const newDraft={...blank};
    let drafts=id?{local:{...(local()||initial)},global:{...(global()||initial)}}:{local:newDraft,global:newDraft};
    let action='save', chosen=scope, resultDraft=null;
    const dialogId=uid('ccm-mode-editor');
    const html=`<div id="${dialogId}" class="ccm-prompt-editor ccm-mode-editor-dialog"><h3>${id?'Редактирование режима':'Новый режим поведения'}</h3>
        ${character&&!forceGlobal?`<div class="ccm-mode-scope" role="group" aria-label="Область применения"><button type="button" class="menu_button active" data-scope-choice="local">Этот пресет</button><button type="button" class="menu_button" data-scope-choice="global">Все пресеты</button></div>`:'<small>Для всех пресетов</small>'}
        <label>Название<input class="text_pole" data-mode-field="name" maxlength="48"></label>
        <div class="ccm-mode-icon-picker"><div class="ccm-mode-icon-heading"><strong>Иконка</strong><small>187 · <i class="fa-solid fa-arrows-left-right" aria-hidden="true"></i></small></div><div class="ccm-mode-icon-grid" role="group" aria-label="Выбор иконки, горизонтальная прокрутка">${MODE_ICON_CHOICES.map(icon=>`<button type="button" class="menu_button" data-mode-icon="${icon}" title="${icon.slice(3)}" aria-label="${icon.slice(3)}"><i class="fa-solid ${icon}"></i></button>`).join('')}</div></div>
        <label class="checkbox_label"><input type="checkbox" data-mode-field="auto"><span>Автоматическая активация</span></label>
        <div data-condition-box><div class="ccm-heading-line"><strong>Условие активации</strong>${helpButton('Условие активации','Кратко опиши состояние или ситуацию, которой соответствует режим. Модель выбирает один подходящий режим; если ни один не подходит — Off.')}</div><textarea class="text_pole" data-mode-field="condition" rows="4" maxlength="4000" placeholder="Playful or romantic attraction."></textarea></div>
        <div class="ccm-mode-editor-actions"><button type="button" class="menu_button" data-mode-reset>Восстановить настройки</button><button type="button" class="menu_button" data-mode-delete><i class="fa-solid fa-trash"></i> Удалить режим</button></div></div>`;
    const popup=new Popup(html,POPUP_TYPE.CONFIRM,'',{leftAlign:true,allowVerticalScrolling:true,okButton:'Сохранить',cancelButton:'Отмена',
        onOpen:()=>{
            const root=document.getElementById(dialogId);if(!root)return;
            const name=root.querySelector('[data-mode-field="name"]'),auto=root.querySelector('[data-mode-field="auto"]'),condition=root.querySelector('[data-mode-field="condition"]');
            const reset=root.querySelector('[data-mode-reset]'),del=root.querySelector('[data-mode-delete]');
            const read=()=>{Object.assign(drafts[scope],{name:name.value,auto:auto.checked,condition:condition.value});};
            const paint=()=>{
                const d=drafts[scope];name.value=d.name;auto.checked=d.auto;condition.value=d.condition;
                root.querySelector('[data-condition-box]').hidden=!d.auto;
                for(const b of root.querySelectorAll('[data-scope-choice]')){b.classList.toggle('active',b.dataset.scopeChoice===scope);b.setAttribute('aria-pressed',String(b.dataset.scopeChoice===scope));}
                for(const b of root.querySelectorAll('[data-mode-icon]')){b.classList.toggle('active',b.dataset.modeIcon===d.icon);b.setAttribute('aria-pressed',String(b.dataset.modeIcon===d.icon));}
                reset.hidden=!(id&&(scope==='local'?global():FACTORY_MODES[id]));
                reset.textContent=scope==='local'?'Восстановить глобальные настройки':'Восстановить заводские настройки';
                del.hidden=!(id&&!MODES.includes(id)&&(scope==='global'?global():local()&&!global()));
            };
            for(const b of root.querySelectorAll('[data-scope-choice]'))b.onclick=()=>{read();scope=b.dataset.scopeChoice;paint();};
            for(const b of root.querySelectorAll('[data-mode-icon]'))b.onclick=()=>{read();drafts[scope].icon=b.dataset.modeIcon;paint();};
            auto.onchange=()=>{read();paint();};
            reset.onclick=()=>{action='reset';chosen=scope;resultDraft=null;popup.complete(1);};
            del.onclick=()=>{action='delete';chosen=scope;resultDraft=null;popup.complete(1);};
            const strip=root.querySelector('.ccm-mode-icon-grid');
            const revealIcon=()=>{
                const selected=strip?.querySelector('[aria-pressed="true"]');
                if(!selected)return;
                const a=selected.getBoundingClientRect(),b=strip.getBoundingClientRect();
                if(a.left<b.left)strip.scrollLeft-=b.left-a.left+4;
                else if(a.right>b.right)strip.scrollLeft+=a.right-b.right+4;
            };
            strip?.addEventListener('wheel',event=>{
                if(event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)||strip.scrollWidth<=strip.clientWidth+1)return;
                const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?strip.clientWidth:1);
                if(delta){event.preventDefault();strip.scrollLeft+=delta;}
            },{passive:false});
            for(const b of root.querySelectorAll('[data-scope-choice]'))b.addEventListener('click',revealIcon);
            root.ccmRead=read;paint();requestAnimationFrame(revealIcon);
        },
        onClosing:p=>{
            if(p.result!==1||action!=='save')return true;
            const root=document.getElementById(dialogId);root?.ccmRead?.();
            chosen=scope;resultDraft={...drafts[scope],name:drafts[scope].name.trim(),condition:drafts[scope].condition.trim()};
            if(!resultDraft.name||(resultDraft.auto&&!resultDraft.condition)){notify('Укажи название и условие автоматической активации','warning');return false;}
            return true;
        }
    });
    const result=await popup.show();
    if((result!==1&&result!==true)||settings!==owner||(character&&!settings.characters.includes(character)))return;
    if(action==='reset'){
        if(chosen==='local'&&character&&global())delete character.localModes[id];
        else if(chosen==='global'&&FACTORY_MODES[id])settings.modeDefinitions[id]={...FACTORY_MODES[id]};
        else return;
    }else if(action==='delete'){
        const affected=chosen==='global'?settings.characters:character?[character]:[];
        const count=affected.reduce((n,c)=>n+promptList(c,id).length,0);
        const ok=await Popup.show.confirm('Удалить режим?',`Режим и ${count} его промпт(ов) будут удалены ${chosen==='global'?'из всех пресетов':'из этого пресета'}. Активные привязки вернутся в Off.`,{okButton:'Удалить',cancelButton:'Отмена'});
        if(!ok||settings!==owner)return;
        if(chosen==='global')delete settings.modeDefinitions[id];
        for(const c of affected){delete c.localModes[id];delete c.modes[id];}
        for(const state of Object.values(settings.chatStates||{}))for(const a of state.assignments||[])if(a.mode===id&&!availableMode(findCharacter(a.characterId),id)){a.mode='off';a.enabled=false;}
    }else{
        if(!resultDraft)return;
        const modeId=id||newModeId(),def=normalizeModeDefinition(modeId,resultDraft);
        if(chosen==='global'){
            const wasLocal=character?.localModes?.[modeId]&&!settings.modeDefinitions[modeId];
            settings.modeDefinitions[modeId]=def;
            if(wasLocal)delete character.localModes[modeId];
        } else if(character){
            const inherited=settings.modeDefinitions[modeId];
            if(inherited&&JSON.stringify(inherited)===JSON.stringify(def))delete character.localModes[modeId];
            else character.localModes[modeId]=def;
        } else return;
        if(character&&ui.editCharacterId===character.id){ui.editMode=modeId;ui.promptOffset=PROMPTS_FIRST;}
    }
    finishModeChange();
}
async function manageGlobalModes(){
    const id=uid('ccm-global-modes');let selected='';
    const html=`<div id="${id}" class="ccm-prompt-editor"><h3>Глобальные режимы</h3><small>Off — системный нейтральный режим.</small><div class="ccm-stack">${Object.values(settings.modeDefinitions).map(d=>`<button type="button" class="menu_button ccm-global-mode-row" data-global-mode="${d.id}"><i class="fa-solid ${d.icon}"></i><strong>${escapeHtml(d.name)}</strong><i class="fa-solid fa-pencil"></i></button>`).join('')}</div><button class="menu_button" data-global-mode="new"><i class="fa-solid fa-plus"></i> Создать режим</button></div>`;
    const popup=new Popup(html,POPUP_TYPE.DISPLAY,'',{leftAlign:true,allowVerticalScrolling:true,onOpen:()=>{const root=document.getElementById(id);root?.addEventListener('click',e=>{const b=e.target.closest('[data-global-mode]');if(b){selected=b.dataset.globalMode;popup.complete(1);}});}});
    await popup.show();if(selected)await editModeDefinition(null,selected==='new'?null:selected,true);
}
function bindHorizontalStrips(content, saved) {
    for(const strip of content.querySelectorAll('.ccm-wheel-strip')){
        const key=strip.dataset.scrollKey;
        if(key&&saved.has(key))strip.scrollLeft=saved.get(key);
        strip.addEventListener('wheel',event=>{
            if(event.ctrlKey||Math.abs(event.deltaX)>Math.abs(event.deltaY)||strip.scrollWidth<=strip.clientWidth+1)return;
            const delta=event.deltaY*(event.deltaMode===1?16:event.deltaMode===2?strip.clientWidth:1);
            if(!delta)return;
            event.preventDefault();strip.scrollLeft+=delta;
        },{passive:false});
    }
    const active=content.querySelector('.ccm-mode-strip .active');
    if(active){const strip=active.parentElement;const a=active.getBoundingClientRect(),b=strip.getBoundingClientRect();if(a.left<b.left)strip.scrollLeft-=b.left-a.left;else if(a.right>b.right)strip.scrollLeft+=a.right-b.right;}
    for(const list of content.querySelectorAll('.ccm-mode-prompt-scroll,.ccm-prompt-preview'))if(saved.has(list.dataset.scrollKey))list.scrollTop=saved.get(list.dataset.scrollKey);
}
function bindEvents() {
    $(document).off('.characterChemistryManager');
    $(globalThis).off('.characterChemistryManager');
    $('#ccm-master-enabled, #ccm-show-floating, #ccm-import-file').off('.characterChemistryManager');
    bindFloatingButton();
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-view]', function () {
        flushCharacterNameSave();
        pickerOpen = false;
        returnToChat = null;
        ui.view = this.dataset.view;
        ui.editCharacterId = null;
        presetSettingsOpen = null;
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-extension-settings [data-action="open"]', showPanel);
    $('#ccm-master-enabled').on('change.characterChemistryManager', function () {
        settings.enabled = this.checked;
        commitSettings();
        clearInjectedPrompt();
        render();
    });
    $(document).on('change.characterChemistryManager', '#ccm-auto-enabled', function () {
        settings.autoEnabled = this.checked;
        commitSettings();
        clearInjectedPrompt();
        render();
    });
    $(document).on('change.characterChemistryManager', '#ccm-show-indicators', function () {
        settings.showIndicators = this.checked;
        commitSettings();
        refreshChemistryIndicators();
    });
    $(document).on('input.characterChemistryManager', '#ccm-auto-prompt', function () {
        settings.autoPrompt = this.value;
        commitSettings();
    });
    $(document).on('click.characterChemistryManager', '#ccm-extension-settings [data-action="reset-auto-prompt"]', function () {
        settings.autoPrompt = cleanAutoPrompt(DEFAULT_AUTO_PROMPT);
        $('#ccm-auto-prompt').val(settings.autoPrompt);
        commitSettings();
    });
    $('#ccm-show-floating').on('change.characterChemistryManager', function () {
        currentFloatingSettings().visible = this.checked;
        commitSettings();
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="help"], .ccm-prompt-editor [data-action="help"]', function () {
        void new Popup(`<div class="ccm-help-dialog"><h3>${escapeHtml(this.dataset.helpTitle)}</h3><p>${escapeHtml(this.dataset.helpText)}</p></div>`, POPUP_TYPE.DISPLAY, '', {leftAlign:true,okButton:'Понятно'}).show();
    });
    $(document).on('input.characterChemistryManager','#ccm-panel #ccm-library-search',function(){
        librarySearch=this.value;
        const term=librarySearch.trim().toLocaleLowerCase();
        const cards=[...document.querySelectorAll('#ccm-panel [data-library-search]')];
        for(const card of cards)card.hidden=!card.dataset.librarySearch.includes(term);
        const empty=document.getElementById('ccm-library-no-results');
        if(empty)empty.hidden=!cards.length||cards.some(c=>!c.hidden);
    });
    $(document).on('click.characterChemistryManager','#ccm-panel [data-action="toggle-preset-settings"]',function(){
        const details=document.getElementById('ccm-preset-settings');if(!details)return;
        details.open=!details.open;presetSettingsOpen=details.open?ui.editCharacterId:null;this.setAttribute('aria-expanded',String(details.open));
    });
    $(document).on('click.characterChemistryManager','#ccm-panel [data-action="rename-preset"]',async function(){
        const c=findCharacter(ui.editCharacterId),owner=settings;if(!c)return;
        const value=await new Popup('Имя пресета',POPUP_TYPE.INPUT,c.name,{okButton:'Сохранить',cancelButton:'Отмена'}).show();
        if(typeof value!=='string'||!value.trim()||settings!==owner||!settings.characters.includes(c))return;
        c.name=value.trim().slice(0,120);commitSettings();render();
    });
    $(document).on('click.characterChemistryManager','#ccm-panel [data-action="new-mode-definition"]',function(){void editModeDefinition(findCharacter(ui.editCharacterId));});
    $(document).on('click.characterChemistryManager','#ccm-panel [data-action="edit-mode-definition"]',function(){void editModeDefinition(findCharacter(ui.editCharacterId),this.dataset.mode);});
    $(document).on('click.characterChemistryManager','#ccm-panel [data-action="manage-global-modes"]',function(){void manageGlobalModes();});
    $(document).on('click.characterChemistryManager','#ccm-panel [data-action="open-preset-settings"]',function(){
        const details=document.getElementById('ccm-preset-settings');
        if(details){details.open=true;presetSettingsOpen=ui.editCharacterId;document.querySelector('.ccm-hero-gear')?.setAttribute('aria-expanded','true');details.scrollIntoView({block:'nearest'});}
    });
    $(document).on('click.characterChemistryManager','#ccm-panel [data-action="paste-avatar"]',function(){void pasteAvatar(findCharacter(this.dataset.characterId));});
    $(document).on('click.characterChemistryManager','#ccm-panel [data-action="link-avatar"]',function(){void linkAvatar(findCharacter(this.dataset.characterId));});
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="toggle-tag-edit"]', function () { tagEditMode=!tagEditMode; render(); });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="filter-tag"]', function () { libraryTag=this.dataset.tagId || null; render(); });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="new-tag"]', function () { void editLibraryTag(null,this.dataset.characterId||null); });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="edit-tag"]', function () { void editLibraryTag(this.dataset.tagId); });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="toggle-character-tag"]', function () {
        const c=findCharacter(this.dataset.characterId), id=this.dataset.tagId;
        if(!c || !settings.tags.some(t=>t.id===id)) return;
        c.tagIds=c.tagIds.includes(id)?c.tagIds.filter(t=>t!==id):[...c.tagIds,id];
        commitSettings(); render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="upload-avatar"]', function () { $('#ccm-avatar-file').trigger('click'); });
    $(document).on('change.characterChemistryManager', '#ccm-panel #ccm-avatar-file', async function () {
        const c=findCharacter(this.dataset.characterId), file=this.files?.[0], owner=settings;
        this.value='';
        if(!c || !file) return;
        try {
            const data=await makeAvatar(file);
            if(settings!==owner || findCharacter(c.id)!==c) return;
            c.avatar=data; commitSettings(); render();
        } catch(error) { notify(error.message||'Не удалось загрузить аватар','error'); }
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="remove-avatar"]', function () {
        const c=findCharacter(this.dataset.characterId);
        if(!c) return;
        c.avatar=''; commitSettings(); render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="add-character"]', addCharacter);
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="import-profile"]', () => $('#ccm-profile-import-file').trigger('click'));
    $(document).on('change.characterChemistryManager', '#ccm-panel #ccm-profile-import-file', function () {
        const file = this.files?.[0];
        importProfile(file);
        this.value = '';
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="export-profile"]', function () {
        exportProfile(this.dataset.characterId);
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="edit-character"]', function () {
        ui.view = 'presets';
        ui.editCharacterId = this.dataset.characterId;
        presetSettingsOpen = null;
        ui.editMode = 'flirt';
        ui.promptOffset = PROMPTS_FIRST;
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="back-presets"]', function () {
        ui.editCharacterId = null;
        presetSettingsOpen = null;
        if (returnToChat && returnToChat === chatStorageKey(getContext())) ui.view = 'chat';
        returnToChat = null;
        render();
    });
    $(document).on('input.characterChemistryManager', '#ccm-panel #ccm-character-name', function () {
        const character = findCharacter(ui.editCharacterId);
        if (!character) return;
        character.name = this.value.slice(0, 120);
        $('#ccm-hero-name').text(character.name || 'Без имени');
        scheduleCharacterNameSave();
    });
    $(document).on('change.characterChemistryManager', '#ccm-panel #ccm-character-name', function () {
        const character = findCharacter(ui.editCharacterId);
        if (!character) return;
        character.name = this.value.trim() || 'Без имени';
        this.value = character.name;
        $('#ccm-hero-name').text(character.name);
        globalThis.clearTimeout(characterNameSaveTimer);
        characterNameSaveTimer = null;
        commitSettings();
    });
    $(document).on('change.characterChemistryManager', '#ccm-panel #ccm-character-alias', function () {
        const character = findCharacter(ui.editCharacterId);
        if (!character) return;
        const candidate = normalizeAlias(this.value);
        if (!candidate || settings.characters.some(c => c.id !== character.id && c.alias === candidate)) {
            this.value = character.alias;
            notify('Алиас должен быть непустым и уникальным', 'warning');
            return;
        }
        character.alias = candidate;
        this.value = candidate;
        commitSettings();
        clearInjectedPrompt();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="delete-character"]', async function () {
        const character = findCharacter(this.dataset.characterId);
        if (!character) return;
        const confirmed = await Popup.show.confirm(
            'Удалить персонажа?',
            `Пресет «${escapeHtml(character.name)}» будет удалён из библиотеки и перестанет работать во всех чатах.`,
            { okButton: 'Удалить', cancelButton: 'Отмена' },
        );
        if (!confirmed) return;
        removeCharacterEverywhere(character.id);
        ui.editCharacterId = null;
        commitSettings();
        clearInjectedPrompt();
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="edit-mode"]', function () {
        if(!availableMode(findCharacter(ui.editCharacterId),this.dataset.mode))return;
        ui.editMode = this.dataset.mode;
        ui.promptOffset = PROMPTS_FIRST;
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="load-more-prompts"]', function () {
        if (this.dataset.scope === 'constructor') ui.constructorOffset += PROMPTS_MORE;
        else ui.promptOffset += PROMPTS_MORE;
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="add-prompt"]', async function () {
        const character = findCharacter(ui.editCharacterId);
        if (!character) return;
        if(!availableMode(character,ui.editMode)||ui.editMode==='off')return;
        await createPrompt(character.modes[ui.editMode]??=([]), { label: 'Новый промпт', text: '', chance: 70, strength: 5 });
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="open-picker"]', function () { pickerOpen = true; render(); });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="close-picker"]', function () { pickerOpen = false; render(); });
    $(document).on('input.characterChemistryManager', '#ccm-panel #ccm-picker-search', function () {
        const value = this.value.trim().toLocaleLowerCase();
        $('#ccm-panel .ccm-picker [data-search]').each(function () { this.hidden = !this.dataset.search.includes(value); this.classList.toggle('ccm-hidden',this.hidden); });
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="create-for-chat"]', createForChat);
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="import-for-chat"]', () => $('#ccm-chat-import-file').trigger('click'));
    $(document).on('change.characterChemistryManager', '#ccm-panel #ccm-chat-import-file', function () {
        const file = this.files?.[0], key = chatStorageKey(getContext());
        this.value = ''; pickerOpen = false; render();
        void importProfile(file, key);
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="attach"]', function () {
        if (attachCharacter(this.dataset.characterId)) render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="rename-assignment"]', async function () {
        const key = chatStorageKey(getContext()), id = this.dataset.characterId, character = findCharacter(id);
        const a = getChatState(false)?.assignments.find(item => item.characterId === id);
        if (!a || !character) return;
        const value = await new Popup('Имя только в этом чате. Пустое поле возвращает имя пресета.', POPUP_TYPE.INPUT, assignmentName(a,character), { okButton:'Сохранить',cancelButton:'Отмена' }).show();
        if (typeof value !== 'string' || key !== chatStorageKey(getContext())) return;
        const current = getChatState(false)?.assignments.find(item => item.characterId === id);
        if (!current) return;
        current.displayName = value.trim().slice(0,120) === character.name ? '' : value.trim().slice(0,120);
        saveChatState(); render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="detach"]', async function () {
        const key = chatStorageKey(getContext()), id = this.dataset.characterId, character = findCharacter(id);
        const a = getChatState(false)?.assignments.find(item => item.characterId === id);
        if (!a || !character) return;
        const confirmed = await Popup.show.confirm('Убрать персонажа из чата?', `«${escapeHtml(assignmentName(a,character))}» перестанет влиять на этот чат. Пресет останется в библиотеке.`, { okButton:'Убрать из чата',cancelButton:'Отмена' });
        if (!confirmed || key !== chatStorageKey(getContext())) return;
        const state = getChatState(false);
        if (!state) return;
        state.assignments = state.assignments.filter(item => item.characterId !== id);
        saveChatState(); clearInjectedPrompt(); render();
    });
    $(document).on('change.characterChemistryManager', '#ccm-panel #ccm-character-limit, #ccm-panel #ccm-global-limit, #ccm-panel [data-limit-unlimited]', function () {
        const id = this.dataset.limitUnlimited || this.id;
        const target = id === 'ccm-global-limit' ? settings.constructor : findCharacter(ui.editCharacterId);
        if (!target) return;
        const input = document.getElementById(id);
        const unlimited = document.querySelector('[data-limit-unlimited="' + id + '"]');
        target.maxInjectsPerTurn = this.dataset.limitUnlimited ? (this.checked ? null : normalizeLimit(input.value) ?? 2) : normalizeLimit(input.value);
        input.value = target.maxInjectsPerTurn ?? '';
        unlimited.checked = target.maxInjectsPerTurn === null;
        commitSettings(); clearInjectedPrompt();
    });

    $(document).on('change.characterChemistryManager', '#ccm-panel [data-action="toggle-character"]', function () {
        const chatState = getChatState(false);
        const assignment = chatState?.assignments.find(item => item.characterId === this.dataset.characterId);
        if (!assignment) return;
        assignment.auto = this.checked;
        saveChatState();
        clearInjectedPrompt();
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="set-mode"]', function () {
        const chatState = getChatState(false);
        const assignment = chatState?.assignments.find(item => item.characterId === this.dataset.characterId);
        if (!assignment || !availableMode(findCharacter(assignment.characterId),this.dataset.mode)) return;
        setAssignmentMode(assignment, this.dataset.mode);
        assignment.auto = false;
        saveChatState();
        clearInjectedPrompt();
        render();
    });
    $(document).on('change.characterChemistryManager', '#ccm-panel #ccm-constructor-enabled', function () {
        settings.constructor.enabled = this.checked;
        commitSettings();
        clearInjectedPrompt();
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="add-constructor-prompt"]', async function () {
        await createPrompt(settings.constructor.prompts, { label: 'Новый общий промпт', text: '', chance: 70, strength: 5 });
    });
    $(document).on('change.characterChemistryManager', '#ccm-panel #ccm-starter-select', async function () {
        const id = String(this.value || '');
        this.value = '';
        const starter = STARTER_PROMPTS.find(item => item.id === id);
        if (!starter) return;
        await createPrompt(settings.constructor.prompts, { label: starter.label, text: starter.text, chance: 70, strength: 6 });
    });
    $(document).on('change.characterChemistryManager', '#ccm-panel .ccm-prompt-row [data-field="enabled"]', function () {
        const card = this.closest('.ccm-prompt-row');
        const prompt = findPromptFromCard(card);
        if (!prompt) return;
        prompt.enabled = this.checked;
        card.classList.toggle('disabled', !prompt.enabled);
        commitSettings();
        clearInjectedPrompt();
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="edit-prompt"]', async function () {
        const card = this.closest('.ccm-prompt-row');
        const prompt = findPromptFromCard(card);
        if (prompt) await openPromptEditor(prompt);
    });
    $(document).on('click.characterChemistryManager', '#ccm-panel [data-action="delete-prompt"]', function () {
        const card = this.closest('.ccm-prompt-row');
        const list = promptListFromCard(card);
        if (!list) return;
        const index = list.findIndex(prompt => prompt.id === card.dataset.promptId);
        if (index >= 0) list.splice(index, 1);
        commitSettings();
        clearInjectedPrompt();
        render();
    });
    $(document).on('click.characterChemistryManager', '#ccm-extension-settings [data-action="export"]', exportSettings);
    $(document).on('click.characterChemistryManager', '#ccm-extension-settings [data-action="import"]', () => $('#ccm-import-file').trigger('click'));
    $('#ccm-import-file').on('change.characterChemistryManager', function () { importSettings(this.files?.[0]); });
}

jQuery(async () => {
    try {
        loadSettings();
        if (!document.getElementById('ccm-mini')) $('body').append(shellHtml());
        if (!document.getElementById('ccm-extension-settings')) $('#extensions_settings2').append(settingsHtml());
        bindEvents();
        render();
        clearInjectedPrompt();
        eventSource.on(event_types.CHAT_CHANGED, () => {
            pendingGeneration = null;
            lastInjection = null;
            pickerOpen = false;
            returnToChat = null;
            presetSettingsOpen = null;
            clearInjectedPrompt();
            ui.view = 'chat';
            ui.editCharacterId = null;
            render();
            recoverLatestChemistryMarker();
            recoverVisibleChemistryMarkers();
        });
        eventSource.on(event_types.GENERATION_AFTER_COMMANDS, (type, _params, dryRun) => {
            if (dryRun) return;
            applyForGeneration(type);
            if (ui.view === 'chat' && !pickerOpen && document.getElementById('ccm-content')) render();
        });
        eventSource.on(event_types.MESSAGE_RECEIVED, handleChemistryReply);
        eventSource.on(event_types.CHARACTER_MESSAGE_RENDERED, (id, type) => {
            if (type !== 'first_message' && !SKIP_ROLL_TYPES.includes(type) && recoverChemistryMarker(id)) persistChemistryRecovery();
            renderChemistryIndicator(id);
        });
        eventSource.on(event_types.MESSAGE_SWIPED, handleChemistrySwipe);
        eventSource.on(event_types.MESSAGE_DELETED, handleChemistryDeletion);
        if (event_types.MORE_MESSAGES_LOADED) eventSource.on(event_types.MORE_MESSAGES_LOADED, recoverVisibleChemistryMarkers);
        if (event_types.CHAT_LOADED) eventSource.on(event_types.CHAT_LOADED, () => { recoverLatestChemistryMarker(); recoverVisibleChemistryMarkers(); });
        if (event_types.MESSAGE_UPDATED) eventSource.on(event_types.MESSAGE_UPDATED, renderChemistryIndicator);
        if (event_types.MESSAGE_EDITED) eventSource.on(event_types.MESSAGE_EDITED, renderChemistryIndicator);
        recoverLatestChemistryMarker();
        recoverVisibleChemistryMarkers();
        console.log('[Character Chemistry] v2.6.0 ready');
    } catch (error) {
        console.error('[Character Chemistry] Failed to initialize:', error);
        notify('Расширение не загрузилось. Подробности — в консоли.', 'error');
    }
});
