import React, { useCallback } from 'react';
import { PUBLIC_BRAND_NAME } from '../../../shared/publicBrand';
import type { AppSettings, HotkeyConfig } from '../../../shared/types';
import { SettingsSection, KeyRecorder } from '../primitives';
import { HotkeyHint } from '../HotkeyHint';
import { recordingGestures } from '../recordingGestures';
import { styles } from './settingsStyles';

export const HotkeysTab: React.FC<{
  settings: AppSettings;
  onHotkeyChange: (key: keyof HotkeyConfig, value: string) => void;
  onResetSection: () => void;
}> = ({ settings, onHotkeyChange, onResetSection }) => {
  // Detect conflicts
  const findConflict = useCallback(
    (currentKey: keyof HotkeyConfig, value: string): string | null => {
      const entries = Object.entries(settings.hotkeys) as [keyof HotkeyConfig, string][];
      for (const [key, hotkey] of entries) {
        if (key !== currentKey && hotkey === value) {
          const labels: Record<keyof HotkeyConfig, string> = {
            toggleRecording: 'Start/Stop Recording',
            manualScreenshot: 'Manual Screenshot',
            pauseResume: 'Pause/Resume',
          };
          return labels[key];
        }
      }
      return null;
    },
    [settings.hotkeys]
  );

  return (
    <div style={styles.tabContent}>
      <SettingsSection
        title="Keyboard Shortcuts"
        description={`Customize global hotkeys for ${PUBLIC_BRAND_NAME}`}
        onReset={onResetSection}
      >
        <KeyRecorder
          label="Start/Stop Recording"
          description="Toggle recording on and off"
          value={settings.hotkeys.toggleRecording}
          onChange={(value) => onHotkeyChange('toggleRecording', value)}
          conflict={findConflict('toggleRecording', settings.hotkeys.toggleRecording)}
        />
        <KeyRecorder
          label="Manual Screenshot"
          description="A riposo apre Screenshot only. Durante la registrazione salva il fotogramma."
          value={settings.hotkeys.manualScreenshot}
          onChange={(value) => onHotkeyChange('manualScreenshot', value)}
          conflict={findConflict('manualScreenshot', settings.hotkeys.manualScreenshot)}
        />
        <KeyRecorder
          label="Pause/Resume"
          description="Temporarily pause active capture"
          value={settings.hotkeys.pauseResume}
          onChange={(value) => onHotkeyChange('pauseResume', value)}
          conflict={findConflict('pauseResume', settings.hotkeys.pauseResume)}
        />
      </SettingsSection>

      <SettingsSection title="Durante la registrazione" description="Sul monitor o nella finestra selezionata, con il timer in movimento.">
        {recordingGestures().map((gesture) => (
          <div key={gesture.id} style={{ marginBlock: 12 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6, alignItems: 'center', fontSize: 13 }}>
              <strong>{gesture.label}</strong>
              <HotkeyHint keys={gesture.keys.split('+')} size="small" />
            </div>
            <p style={{ margin: '5px 0', fontSize: 12, lineHeight: 1.4 }}>{gesture.description}</p>
          </div>
        ))}
      </SettingsSection>
    </div>
  );
};
