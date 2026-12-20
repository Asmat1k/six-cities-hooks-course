import {fileURLToPath} from 'node:url';
import babel from '@rolldown/plugin-babel';
import react, {reactCompilerPreset} from '@vitejs/plugin-react';
import {defineConfig, type Plugin} from 'vite';
import {
  DESKTOP_MIN_WIDTH,
  PHONE_MAX_WIDTH,
  TABLET_MAX_WIDTH,
  TABLET_MIN_WIDTH,
} from './src/shared/lib/breakpoints';

const CSS_BREAKPOINT_TOKENS: Record<string, string> = {
  '{{PHONE_MAX_WIDTH}}': String(PHONE_MAX_WIDTH),
  '{{TABLET_MIN_WIDTH}}': String(TABLET_MIN_WIDTH),
  '{{TABLET_MAX_WIDTH}}': String(TABLET_MAX_WIDTH),
  '{{DESKTOP_MIN_WIDTH}}': String(DESKTOP_MIN_WIDTH),
};

const CSS_BREAKPOINT_TOKEN_PATTERN =
  /\{\{(PHONE_MAX_WIDTH|TABLET_MIN_WIDTH|TABLET_MAX_WIDTH|DESKTOP_MIN_WIDTH)\}\}/g;

function cssBreakpointTokens(): Plugin {
  return {
    name: 'css-breakpoint-tokens',
    enforce: 'pre',
    transform(code, id) {
      if (!id.split('?')[0].endsWith('.css') || !code.includes('{{')) {
        return null;
      }

      return {
        code: code.replace(
          CSS_BREAKPOINT_TOKEN_PATTERN,
          (token) => CSS_BREAKPOINT_TOKENS[token] ?? token,
        ),
        map: null,
      };
    },
  };
}

export default defineConfig({
  plugins: [
    react(),
    babel({presets: [reactCompilerPreset()]}),
    cssBreakpointTokens(),
  ],
  css: {
    preprocessorOptions: {
      scss: {
        additionalData: `$tablet-min-width: ${String(TABLET_MIN_WIDTH)}px; $phone-max-width: ${String(PHONE_MAX_WIDTH)}px;\n`,
      },
    },
  },
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
