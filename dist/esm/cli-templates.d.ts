type Framework = 'next' | 'nuxt' | 'react' | 'vue';
type Render = 'server' | 'static';
type TemplateFile = {
    name: string;
    dest: string;
    needs?: string[];
    content: string;
};
declare function templatesFor(framework: Framework, render: Render | undefined): TemplateFile[];
export { templatesFor };
export type { Framework, Render, TemplateFile };
