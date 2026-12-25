/** Loads modules as an English page does: js/shell/i18n.js reads the language once, so this file must be imported first. */
globalThis.location = {search: '?lang=en', pathname: '/roadaccessibility/'};
globalThis.document = {querySelector: selector => (selector.includes('citymeter:languages') ? {getAttribute: () => 'th en'} : null), documentElement: {dataset: {}}, addEventListener() {}};
globalThis.MutationObserver = undefined;
