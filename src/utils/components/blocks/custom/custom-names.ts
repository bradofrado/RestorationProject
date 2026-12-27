/** Apart from the components themselves, because the server checks these too */
export const CUSTOM_COMPONENT_OPTIONS = ['BOM Names Heatmap'] as const;

export type CustomComponentKey = (typeof CUSTOM_COMPONENT_OPTIONS)[number];
