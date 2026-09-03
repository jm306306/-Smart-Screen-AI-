/**
 * 主题 Schema
 * Design Token 驱动的大屏换肤。
 */
import { z } from 'zod';

export const themeSchema = z.object({
  id: z.string().describe('主题 key，如 pipeline-blue'),
  name: z.string().describe('主题名称'),
  tokens: z.object({
    primary: z.string().describe('主色'),
    accent: z.string().describe('强调色'),
    background: z.string().describe('大屏背景色'),
    panelBg: z.string().describe('面板背景色'),
    textColor: z.string().describe('主文本色'),
    textSecondary: z.string().describe('次文本色'),
    borderColor: z.string().describe('边框色'),
    fontFamily: z.string().optional(),
    borderRadius: z.number().default(8),
  }),
});

export type ThemeConfig = z.infer<typeof themeSchema>;
