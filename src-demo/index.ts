import type { WebMidiLinkOptions } from '@/types/WebMidiLinkOptions';

import SoundFont from '@/index';
import '@/WebMidiLink.scss';
import './index.scss';

/**
 * Main entry point (index.html) for the SoundFont Synthesizer application.
 *
 * This script initializes the Web MIDI Link, sets up event listeners for file input and drag-and-drop,
 * and manages the user interface for loading SoundFont files and displaying build information.
 *
 * @author Logue <logue@hotmail.co.jp>
 */

// Constants
const CSS_CLASS = {
  DRAG_ACTIVE: 'drag-active'
} as const;

const ELEMENT_IDS = {
  FILE_INPUT: 'file',
  DRAG_AREA: 'drag',
  BUILD_TIME: 'build',
  DARK_MODE_TOGGLE: 'toggleDarkMode',
  SOUNDFONT_NAME: 'soundfont'
} as const;

// Default options
const defaultOptions: Partial<WebMidiLinkOptions> = {
  drawSynth: true,
  placeholder: 'placeholder',
  colorMode: 'auto'
};

// Merge options from URL parameters (replaces query-string dependency)
const searchParams = Object.fromEntries(new URLSearchParams(window.location.search));
const hashParams = Object.fromEntries(new URLSearchParams(window.location.hash.replace(/^#/, '')));

const options: Partial<WebMidiLinkOptions> = {
  ...defaultOptions,
  ...(searchParams as Partial<WebMidiLinkOptions>),
  ...(hashParams as Partial<WebMidiLinkOptions>)
};

const wml = new SoundFont.WebMidiLink(options);

/**
 * Extract filename from URL
 */
function extractFilename(url: string): string {
  const match = decodeURIComponent(url).match('.+/(.+?)([?#;].*)?$');
  return match ? match[1] : url;
}

/**
 * Update soundfont display name
 */
function updateSoundfontName(name: string): void {
  const el = document.getElementById(ELEMENT_IDS.SOUNDFONT_NAME);
  if (el) {
    el.innerText = name;
  }
}

/**
 * Load sound font from file
 */
async function loadSoundFont(file: File): Promise<void> {
  const buffer = await file.arrayBuffer();
  updateSoundfontName(file.name);
  wml.setupByBuffer(new Uint8Array(buffer));
}

/**
 * Setup drag area visual feedback
 */
function setupDragHandlers(element: HTMLElement): void {
  element.addEventListener(
    'drop',
    event => {
      const files = (event as DragEvent).dataTransfer?.files;
      if (files?.length) {
        event.preventDefault();
        event.stopPropagation();
        loadSoundFont(files[0]);
      }
      element.classList.remove(CSS_CLASS.DRAG_ACTIVE);
    },
    {
      capture: false
    }
  );

  element.addEventListener(
    'dragover',
    event => {
      event.preventDefault();
      event.stopPropagation();
      element.classList.add(CSS_CLASS.DRAG_ACTIVE);
    },
    {
      capture: false
    }
  );

  element.addEventListener(
    'dragleave',
    event => {
      event.preventDefault();
      event.stopPropagation();
      element.classList.remove(CSS_CLASS.DRAG_ACTIVE);
    },
    {
      capture: false
    }
  );
}

/**
 * Setup color mode watcher
 */
function setupColorModeWatcher(toggle: HTMLInputElement): void {
  const mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
  mediaQuery.addEventListener('change', () => {
    if (document.documentElement.getAttribute('data-bs-theme')) {
      return;
    }
    wml.setColorMode(options.colorMode);
    toggle.checked = mediaQuery.matches;
  });
}

// DOM Content Loaded
document.addEventListener(
  'DOMContentLoaded',
  () => {
    const fileInput = document.getElementById(ELEMENT_IDS.FILE_INPUT) as HTMLInputElement;
    const dragArea = document.getElementById(ELEMENT_IDS.DRAG_AREA) as HTMLElement;
    const buildTime = document.getElementById(ELEMENT_IDS.BUILD_TIME) as HTMLTimeElement;
    const darkModeToggle = document.getElementById(
      ELEMENT_IDS.DARK_MODE_TOGGLE
    ) as HTMLInputElement;

    // Setup load callback
    wml.setLoadCallback(() => {
      dragArea.classList.remove(CSS_CLASS.DRAG_ACTIVE);
      updateSoundfontName(extractFilename(wml.getUrl()));
    });

    // Display build time
    buildTime.dateTime = SoundFont.build;
    buildTime.innerText = new Date(SoundFont.build).toLocaleString();

    // Initialize WebMidiLink
    wml.setup();

    // Setup color mode watcher
    darkModeToggle.checked = document.documentElement.dataset.bsTheme === 'dark';
    setupColorModeWatcher(darkModeToggle);

    // File input change handler
    fileInput.addEventListener(
      'change',
      event => {
        event.preventDefault();
        if (fileInput.files?.[0]) {
          loadSoundFont(fileInput.files[0]);
          fileInput.value = '';
        }
      },
      {
        capture: false
      }
    );

    // Setup drag and drop handlers
    setupDragHandlers(dragArea);

    // Dark mode toggle handler
    darkModeToggle.addEventListener('change', e => {
      const target = e.target as HTMLInputElement;
      wml.setColorMode(target.checked ? 'dark' : 'light');
    });
  },
  {
    capture: false
  }
);

// Hash change handler
window.addEventListener(
  'hashchange',
  () => {
    const urlParams = Object.fromEntries(
      new URLSearchParams(window.location.hash.replace(/^#/, ''))
    );
    if (urlParams.url) {
      wml.setup(urlParams.url);
    }
  },
  {
    capture: false
  }
);
