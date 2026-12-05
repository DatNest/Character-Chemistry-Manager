const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const sourcePath = path.join(__dirname, 'index.js');
let source = fs.readFileSync(sourcePath, 'utf8');
source = source.replace(/^import .*;\r?\n/gm, '');
source = source.slice(0, source.indexOf('jQuery(async () =>'));

let popupCreates = 0;
class MockPopup {
    constructor(content, type, inputValue, options) {
        popupCreates += 1;
        this.content = content;
        this.type = type;
        this.inputValue = inputValue;
        this.options = options;
        this.shown = false;
    }
    show() {
        this.shown = true;
        return Promise.resolve(null);
    }
}

const context = vm.createContext({
    console,
    crypto: { randomUUID: () => 'test-id' },
    localStorage: { getItem: () => null },
    setExtensionPrompt: () => {},
    updateMessageBlock: () => {},
    extension_prompt_types: { IN_CHAT: 1 },
    getContext: () => context.mockContext,
    Math: Object.create(Math),
    Popup: MockPopup,
    POPUP_TYPE: { INPUT: 3, DISPLAY: 4 },
    chat_metadata: {},
    saveMetadata: () => {},
    updateChatMetadata: values => { context.chat_metadata = { ...(context.chat_metadata || {}), ...values }; },
});
context.globalThis = context;
context.mockContext = {
    extensionSettings: {},
    chatMetadata: { character_chemistry_manager: { assignments: [] } },
    chatId: 'test-chat',
    characterId: 0,
    characters: [{ name: 'Test Character' }],
    getCurrentChatId: () => 'test-chat',
    saveSettingsDebounced() {},
    saveMetadata() {},
};

vm.runInContext(source, context, { filename: sourcePath });
assert.equal(vm.runInContext('showPanel(); managerPopup.shown && managerPopup.type === POPUP_TYPE.DISPLAY', context), true);
vm.runInContext('showPanel()', context);
assert.equal(popupCreates, 1, 'Repeated clicks must not open duplicate manager popups');
assert.equal(vm.runInContext('managerPopup.options.onClose(); managerPopup === null', context), true);
const floatingMigration = vm.runInContext(`normalizeSettings({
    showFloating: false,
    floating: { mobile: { position: { x: 2, y: -1 } } }
}).floating`, context);
assert.deepEqual(JSON.parse(JSON.stringify(floatingMigration)), {
    desktop: { visible: false, position: null },
    mobile: { visible: true, position: { x: 1, y: 0 } },
});
vm.runInContext(`
    settings = normalizeSettings({
        enabled: true,
        characters: [
            {
                id: 'alex',
                name: 'Alex',
                modes: {
                    flirt: [{ id: 'a1', label: 'Eyes', text: 'FLIRT_ONLY', enabled: true, strength: 4, chance: 100 }],
                    spicy: [{ id: 'a2', label: 'Heat', text: 'SPICY_ONLY', enabled: true, strength: 7, chance: 100 }],
                    sex: [],
                },
            },
            {
                id: 'mia',
                name: 'Mia',
                modes: {
                    flirt: [],
                    spicy: [{ id: 'm1', label: 'Voice', text: 'MIA_SPICY', enabled: true, strength: 6, chance: 100 }],
                    sex: [],
                },
            },
        ],
        constructor: {
            enabled: true,
            prompts: [
                { id: 'g1', label: 'Global', text: 'GLOBAL_RULE', enabled: true, strength: 3, chance: 100 },
                { id: 'g2', label: 'Never', text: 'NEVER_RULE', enabled: true, strength: 10, chance: 0 },
            ],
        },
        legacyMigrated: true,
    });
`, context);

context.mockContext.chatMetadata.character_chemistry_manager.assignments = [
    { characterId: 'alex', mode: 'flirt' },
    { characterId: 'mia', mode: 'spicy' },
];
context.Math.random = () => 0.5;

const prompt = vm.runInContext('buildGenerationPrompt()', context);
assert.match(prompt, /Character\/source: Alex/);
assert.match(prompt, /FLIRT_ONLY/);
assert.doesNotMatch(prompt, /SPICY_ONLY/);
assert.match(prompt, /Character\/source: Mia/);
assert.match(prompt, /MIA_SPICY/);
assert.match(prompt, /GLOBAL_RULE/);
assert.doesNotMatch(prompt, /NEVER_RULE/);
assert.match(prompt, /Strength: 4\/10/);

const assignments = vm.runInContext(`normalizeAssignments([
    { characterId: 'alex', mode: 'sex' },
    { characterId: 'alex', mode: 'flirt' },
    { characterId: 'mia', mode: 'unknown' },
    { characterId: 'zoe', enabled: false, mode: 'spicy' }
])`, context);
assert.deepEqual(JSON.parse(JSON.stringify(assignments)), [
    { characterId: 'alex', enabled: true, mode: 'sex', auto: false },
    { characterId: 'mia', enabled: false, mode: 'off', auto: true },
    { characterId: 'zoe', enabled: false, mode: 'off', auto: true },
]);

assert.equal(vm.runInContext('activeAssignmentCount()', context), 2);
assert.equal(vm.runInContext('getChatState(false).assignments === getChatState(false).assignments', context), true, 'Canonical chat assignments should be reused while unchanged');
context.mockContext.chatMetadata.character_chemistry_manager.assignments[0].enabled = false;
const disabledPrompt = vm.runInContext('buildGenerationPrompt()', context);
assert.doesNotMatch(disabledPrompt, /FLIRT_ONLY/);
assert.equal(vm.runInContext('activeAssignmentCount()', context), 1);
vm.runInContext('setAssignmentMode(getChatState(false).assignments[0], "flirt")', context);

const primaryMetadata = context.mockContext.chatMetadata;
context.chat_metadata = { character_chemistry_manager: { assignments: [{ characterId: 'alex', enabled: true, mode: 'spicy' }] } };
context.mockContext.chatId = 'legacy-chat';
context.mockContext.chatMetadata = null;
assert.equal(vm.runInContext('getChatState(false).assignments[0].mode', context), 'spicy');
context.mockContext.chatId = 'test-chat';
context.mockContext.chatMetadata = primaryMetadata;

const openChatContext = context.mockContext;
context.mockContext = { chatMetadata: {}, chatId: null, characterId: -1, groupId: null, chat: [] };
assert.equal(vm.runInContext('getChatState()', context), null);
context.mockContext = openChatContext;

context.chat_metadata = null;
context.mockContext.chatId = 'fresh-chat';
context.mockContext.chatMetadata = null;
assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('getChatState().assignments', context))), []);
context.mockContext.chatId = 'test-chat';
context.mockContext.chatMetadata = primaryMetadata;

// Save distinct enabled profiles for two different chats; recover even if chat
// metadata is absent after reload, and do not count only populated prompt modes.
context.mockContext.chatId = 'recovery-A';
context.mockContext.chatMetadata = {};
vm.runInContext('getChatState(true).assignments.push({characterId:"alex", enabled:true, mode:"sex"}); saveChatState()', context);
assert.equal(vm.runInContext('activeAssignmentCount()', context), 1, 'Badge counts enabled profiles even without prompts');
assert.equal(vm.runInContext('settings.chatStates["character:index-0:recovery-A"].assignments[0].mode', context), 'sex');

context.mockContext.chatId = 'recovery-B';
context.mockContext.chatMetadata = {};
assert.equal(vm.runInContext('getChatState(true).assignments.length', context), 0, 'New chat must not inherit another chat');
vm.runInContext('getChatState(true).assignments.push({characterId:"mia", enabled:true, mode:"spicy"}); saveChatState()', context);

context.mockContext.chatId = 'recovery-A';
context.mockContext.chatMetadata = {};
assert.equal(vm.runInContext('getChatState(true).assignments[0].mode', context), 'sex', 'Chat A should restore its preset after reload');
context.mockContext.chatId = 'recovery-B';
context.mockContext.chatMetadata = {};
assert.equal(vm.runInContext('getChatState(true).assignments[0].characterId', context), 'mia', 'Chat B should restore independently');

context.mockContext.chatId = 'test-chat';
context.mockContext.chatMetadata = primaryMetadata;

const chatHtml = vm.runInContext('renderChatView()', context);
assert.match(chatHtml, /data-action="toggle-character"/);
assert.match(chatHtml, /Инжект сейчас/);
assert.match(chatHtml, /Alex — Flirt/);

assert.equal(vm.runInContext(`escapeHtml('<img src=x onerror=1>')`, context), '&lt;img src=x onerror=1&gt;');
assert.equal(vm.runInContext(`uniqueImportedName('Alex')`, context), 'Alex (импорт)');
assert.equal(vm.runInContext(`safeFilePart('A/B:*?')`, context), 'A-B-');

const manifest = JSON.parse(fs.readFileSync(path.join(__dirname, 'manifest.json'), 'utf8'));
assert.equal(manifest.version, '2.4.4');
assert.equal(manifest.auto_update, false);

assert.match(source, /character-chemistry-profile/);
assert.match(source, /function exportProfile/);
assert.match(source, /async function importProfile/);
assert.match(source, /new Popup\(/);
assert.match(source, /POPUP_TYPE\.DISPLAY/);
assert.match(source, /function panelHtml\(/);
assert.match(source, /class="menu_button/);
assert.match(source, /class="text_pole/);
assert.match(source, /settingsSectionWrap/);
assert.match(source, /checkbox_label/);
assert.doesNotMatch(source, /ccm-prompt-card/);
assert.doesNotMatch(source, /data-action="add-starter"/);
assert.doesNotMatch(source, /drawer-content openDrawer/);
assert.doesNotMatch(source, /data-action="close"/);
assert.match(source, /data-action="toggle-character"/);
assert.match(source, /function injectionStatusHtml\(/);
assert.match(source, /function bindFloatingButton\(/);
assert.match(source, /function chatStorageKey\(/);
assert.match(source, /function saveChatState\(/);
assert.match(source, /restoreBackup/);
assert.match(source, /\.ccm-badge/);
assert.doesNotMatch(source, /\$\(document\)\.on\('[^']*', '\[data-/);
assert.match(source, /function scheduleFloatingButtonPosition\(/);
assert.match(source, /if \(!content\)/);
assert.match(source, /PROMPTS_FIRST = 30/);
assert.match(source, /fullPreview\.slice\(0, 240\)/);
assert.match(source, /cachedNormalizeAssignments/);
assert.match(source, /scheduleCharacterNameSave/);
assert.match(source, /ccmPointerBound/);
assert.doesNotMatch(source, /MutationObserver|setInterval\(/);
assert.match(source, /addEventListener\('pointerdown'/);
assert.match(source, /addEventListener\('pointermove'/);
assert.doesNotMatch(source, /\$\('#ccm-mini'\)\.on\('click/);

const styleSource = fs.readFileSync(path.join(__dirname, 'style.css'), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
assert.match(styleSource, /#ccm-mini\.ccm-mini:not\(\.ccm-hidden\)/);
assert.match(styleSource, /position:\s*fixed !important/);
assert.match(styleSource, /#ccm-mini \.ccm-badge/);
assert.match(styleSource, /var\(--SmartThemeBodyColor/);
const styleWithoutThemeBadge = styleSource.replace(/#ccm-mini \.ccm-badge\s*\{[^}]*\}/g, '');
for (const property of ['color', 'background', 'border', 'border-radius', 'box-shadow', 'font', 'font-family', 'font-size', 'opacity', 'filter', 'backdrop-filter']) {
    assert.doesNotMatch(styleWithoutThemeBadge, new RegExp(`(^|[;{]\\s*)${property}\\s*:`, 'm'), `style.css must not define ${property}`);
}


// Auto mode, alias protocol, clean posts, per-swipe indicators, independent Aftercare.
vm.runInContext(
    "settings = normalizeSettings({ characters: [{ id:'alex', name:'Alex', alias:'alex', modes:{ aftercare:[{ text:'AFTERCARE_ONLY', chance:100 }] } }, { id:'mia', name:'Mia', alias:'mia' }, { id:'other', name:'Other', alias:'alex' }], autoPrompt:'CUSTOM_TRACKER' })",
    context);
context.mockContext.chatId = 'auto-test';
context.mockContext.chatMetadata = { character_chemistry_manager: { assignments: [
    { characterId:'alex', enabled:false, mode:'off', auto:true },
    { characterId:'mia', enabled:false, mode:'off', auto:true },
    { characterId:'other', enabled:false, mode:'off', auto:false },
] } };
context.mockContext.chat = [];
assert.match(vm.runInContext('buildTrackerPrompt()', context), /CUSTOM_TRACKER/);
assert.match(vm.runInContext('buildTrackerPrompt()', context), /"alias":"alex"/);
assert.doesNotMatch(vm.runInContext('buildTrackerPrompt()', context), /"alias":"alex-2"/);
assert.equal(vm.runInContext('settings.characters[2].alias', context), 'alex-2');
assert.equal(vm.runInContext('parseChemistryTag("Hello <ccm>alex:flirt</ccm> later")', context), null);
assert.equal(vm.runInContext('parseChemistryTag("Hello\\n<ccm>alex:flirt;alex:off</ccm>").updates.size', context), 0);
vm.runInContext('applyForGeneration()', context);
context.mockContext.chat.push({ mes:'Post\n<ccm>alex:aftercare;unknown:spicy</ccm>', swipe_id:0, swipes:['Post\n<ccm>alex:aftercare;unknown:spicy</ccm>'], swipe_info:[{extra:{}}], extra:{} });
vm.runInContext('handleChemistryReply(0, "normal")', context);
assert.equal(context.mockContext.chat[0].mes, 'Post');
assert.equal(context.mockContext.chat[0].swipes[0], 'Post');
assert.equal(vm.runInContext('effectiveMode(getChatState(false).assignments[0])', context), 'aftercare');
assert.equal(vm.runInContext('effectiveMode(getChatState(false).assignments[1])', context), 'off');
assert.match(vm.runInContext('buildGenerationPrompt()', context), /AFTERCARE_ONLY/);
assert.equal(vm.runInContext('chemistryIndicatorItems(messageSnapshot(getContext().chat[0]))[0].mode', context), 'aftercare');
vm.runInContext('applyForGeneration("swipe")', context);
context.mockContext.chat[0].swipe_id = 1;
context.mockContext.chat[0].mes = 'Alternative';
context.mockContext.chat[0].swipes.push('Alternative');
context.mockContext.chat[0].swipe_info.push({extra:{}});
vm.runInContext('handleChemistryReply(0, "swipe")', context);
assert.equal(vm.runInContext('effectiveMode(getChatState(false).assignments[0])', context), 'off');
context.mockContext.chat[0].swipe_id = 0;
context.mockContext.chat[0].extra = context.mockContext.chat[0].swipe_info[0].extra;
vm.runInContext('handleChemistrySwipe(0)', context);
assert.equal(vm.runInContext('effectiveMode(getChatState(false).assignments[0])', context), 'aftercare');
vm.runInContext('settings.autoEnabled = false', context);
assert.equal(vm.runInContext('buildTrackerPrompt()', context), '');
assert.match(vm.runInContext('buildGenerationPrompt()', context), /AFTERCARE_ONLY/);


vm.runInContext('settings.autoEnabled = true', context);
vm.runInContext('applyForGeneration()', context);
context.mockContext.chat.push({mes:'Next\n<ccm>alex:off;mia:flirt;alex-2:spicy</ccm>', extra:{}});
vm.runInContext('handleChemistryReply(1, "normal")', context);
assert.equal(context.mockContext.chat[1].mes, 'Next');
assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('getChatState(false).assignments.map(effectiveMode)', context))), ['off','flirt','off']);
assert.equal(vm.runInContext('chemistryIndicatorItems(messageSnapshot(getContext().chat[1])).length', context), 2);
vm.runInContext('applyForGeneration()', context);
context.mockContext.chat.push({mes:'No changes', extra:{}});
vm.runInContext('handleChemistryReply(2, "normal")', context);
assert.equal(vm.runInContext('chemistryIndicatorItems(messageSnapshot(getContext().chat[2])).length', context), 0);
assert.deepEqual(JSON.parse(JSON.stringify(vm.runInContext('getChatState(false).assignments.map(effectiveMode)', context))), ['off','flirt','off']);


assert.match(vm.runInContext('buildTrackerPrompt()', context), /⟦CCM:alias:mode;alias:mode⟧/);
assert.equal(vm.runInContext('parseChemistryTag("Hello\\n⟦CCM:alex:aftercare⟧").text', context), 'Hello');
assert.equal(vm.runInContext('parseChemistryTag("Hello\\nchar-2:aftercare", ["char-2"]).updates.get("char-2")', context), 'aftercare');
assert.equal(vm.runInContext('parseChemistryTag("Hello\\nchar-2:aftercare", ["alex"])', context), null);
assert.equal(vm.runInContext('parseChemistryTag("Hello char-2:aftercare", ["char-2"])', context), null);
assert.equal(vm.runInContext('parseChemistryTag("Hello\\n&lt;ccm&gt;alex:flirt&lt;/ccm&gt;").text', context), 'Hello');
vm.runInContext('applyForGeneration()', context);
context.mockContext.chat.push({mes:'Post\nalex:aftercare', extra:{}, swipe_id:0, swipes:['Post\nalex:aftercare'], swipe_info:[{extra:{}}]});
vm.runInContext('handleChemistryReply(3, "normal")', context);
assert.equal(context.mockContext.chat[3].mes, 'Post');
assert.equal(context.mockContext.chat[3].swipes[0], 'Post');
assert.equal(vm.runInContext('chemistryIndicatorItems(messageSnapshot(getContext().chat[3]))[0].mode', context), 'aftercare');
context.mockContext.chat.push({mes:'Recovered\n⟦CCM:alex:off;mia:off⟧',extra:{}});
vm.runInContext('recoverLatestChemistryMarker()', context);
assert.equal(context.mockContext.chat[4].mes, 'Recovered');
assert.equal(vm.runInContext('chemistryIndicatorItems(messageSnapshot(getContext().chat[4])).length', context), 2);

assert.equal(vm.runInContext('parseChemistryTag("Post\\nchar-2:aftercare", ["alex"], true).text', context), 'Post');
assert.equal(vm.runInContext('parseChemistryTag("Post\\nchar-2:aftercare\\n⟦MAWS_THOUGHT:ID|SCENE|text⟧", ["char-2"]).text', context), 'Post\n\n⟦MAWS_THOUGHT:ID|SCENE|text⟧');
assert.equal(vm.runInContext('parseChemistryTag("Post<br>char-2:aftercare</p>", ["char-2"]).updates.get("char-2")', context), 'aftercare');
assert.equal(vm.runInContext('parseChemistryTag("Post\\n**alex:\\u2007aftercare**\\n", ["alex"]).text', context), 'Post');
assert.equal(vm.runInContext('parseChemistryTag("I mentioned char-2:aftercare in prose", ["char-2"], true)', context), null);
context.mockContext.chat.push({mes:'Old post\nalex:aftercare',extra:{}}, {mes:'Latest',extra:{}});
vm.runInContext('recoverChemistryMarker(5)', context);
assert.equal(context.mockContext.chat[5].mes, 'Old post');
assert.equal(vm.runInContext('chemistryIndicatorItems(messageSnapshot(getContext().chat[5]))[0].mode', context), 'aftercare');
assert.equal(vm.runInContext('effectiveMode(getChatState(false).assignments[0])', context), 'off');
context.mockContext.chat.push({mes:'Text',extra:{display_text:'Text<br>alex:aftercare'}});
vm.runInContext('recoverLatestChemistryMarker()', context);
assert.equal(context.mockContext.chat[7].mes, 'Text');
assert.doesNotMatch(context.mockContext.chat[7].extra.display_text, /alex:aftercare/);
assert.equal(vm.runInContext('effectiveMode(getChatState(false).assignments[0])', context), 'aftercare');
context.mockContext.chat.push({mes:'Unknown\nchar-2:aftercare',extra:{}});
vm.runInContext('recoverLatestChemistryMarker()', context);
assert.equal(context.mockContext.chat[8].mes, 'Unknown');
assert.equal(vm.runInContext('effectiveMode(getChatState(false).assignments[1])', context), 'off');

 // Regression: a long HUD JSON block following a correctly formed CCM tag.
 const longHud = '[HUD]\n' + String.fromCharCode(96).repeat(3) + 'json\n' + JSON.stringify({hud:'x'.repeat(25000)}) + '\n' + String.fromCharCode(96).repeat(3);
 const thought = '⟦MAWS_THOUGHT:MAWS_CHAT_CHARACTER|SCENE|Двадцать пять минут⟧';
 const score = '<!-- [LOVE_SCORE:8.7] -->';
 const longPost = 'Пост.\n' + thought + '\n<ccm>char-2:aftercare</ccm>\n' + score + '\n\n' + longHud;
 context.longPost = longPost;
 const parsedLong = vm.runInContext('parseChemistryTag(longPost, ["char-2"], true)', context);
 assert.equal(parsedLong.updates.get('char-2'), 'aftercare');
 assert.equal(parsedLong.text, longPost.replace('<ccm>char-2:aftercare</ccm>', ''));
 context.mockContext.chatId = 'hud-regression';
 context.mockContext.chatMetadata = {character_chemistry_manager:{assignments:[{characterId:'alex',auto:true,enabled:false,mode:'off'}]}};
 vm.runInContext('findCharacter("alex").alias = "char-2"', context);
 context.mockContext.chat = [{mes:longPost,extra:{},swipe_id:0,swipes:[longPost],swipe_info:[{extra:{}}]}];
 vm.runInContext('recoverLatestChemistryMarker()', context);
 assert.equal(context.mockContext.chat[0].mes, parsedLong.text);
 assert.equal(context.mockContext.chat[0].swipes[0], parsedLong.text);
 assert.equal(vm.runInContext('effectiveMode(getChatState(false).assignments[0])', context), 'aftercare');
 assert.equal(vm.runInContext('chemistryIndicatorItems(messageSnapshot(getContext().chat[0]))[0].mode', context), 'aftercare');
 assert.match(source, /icon\.className = 'fa-solid ' \+ MODE_ICONS\[item\.mode\]/);
assert.match(source, /aftercare: 'fa-mug-hot'/);
assert.doesNotMatch(source, /part\.textContent = MODE_ICONS/);
console.log('Character Chemistry verification: OK');
