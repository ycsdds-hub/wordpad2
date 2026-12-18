/// <reference types="vite/client" />

import type { ProjectApi, ProjectFolderApi } from '@genoffice/project-store'
import type { SplitPaneBridge } from '@genoffice/electron-utils/split-pane-bridge'
import type { AppChoiceSource } from '@genoffice/ui'
import type { MarkdownApi } from '../shared/ipc'
import type { ManuscriptBridge } from '../shared/manuscript-ipc'

declare global {
  interface Window {
    /** project folders (decision 0088); absent outside the shell or with an older preload */
    projectFolderApi?: ProjectFolderApi
    markdownApi: MarkdownApi
    projectApi?: Pick<ProjectApi, 'resolveChat' | 'appendChat' | 'loadChat' | 'rebindChat'>
    /** present inside the shell; a standalone run has no split panes */
    aiOfficeSplit?: SplitPaneBridge
    /** the editor choice and AI-off switch, read and hear only; absent outside the shell */
    aiOfficeEditorChoice?: AppChoiceSource
    /** wordpad2 fork: manuscript folders; absent with an older preload */
    wordpad2Manuscript?: ManuscriptBridge
  }
}

export {}
