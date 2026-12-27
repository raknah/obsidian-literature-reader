/** Never a Templater command: words come from pages, dictionaries and models, and a template is run as code. */
export const inert = (s: string) => s.replace(/<%/g, '<\u200b%').replace(/%>/g, '%\u200b>');
