<script lang="ts">
  import Group from './ui/Group.svelte';
  import Slider from './ui/Slider.svelte';
  import Chips from './ui/Chips.svelte';
  import Toggle from './ui/Toggle.svelte';
  import { t, i18n, setLang } from './i18n.svelte';
  import {
    settings,
    persist,
    resetSettings,
    FONTS,
    type CharsetId,
    type ColorMode,
    type AppTheme
  } from './settings.svelte';
  import { vcam, vcamState, installVcam, uninstallVcam, setVcamResolution } from './vcam.svelte';

  let {
    cameras,
    onsnapshot,
    oncopy,
    copied
  }: {
    cameras: MediaDeviceInfo[];
    onsnapshot: () => void;
    oncopy: () => void;
    copied: boolean;
  } = $props();

  // A camera picked by hand wins over the automatic choice, also after a restart.
  function pickCamera(id: string) {
    settings.cameraManual = true;
    settings.cameraId = id;
    persist();
  }

  const charsets = $derived<{ id: CharsetId; label: string }[]>([
    { id: 'classic', label: t('classic') },
    { id: 'detailed', label: t('detailed') },
    { id: 'blocks', label: t('blocks') },
    { id: 'text', label: t('text') },
    { id: 'custom', label: t('custom') }
  ]);
  const colorModes = $derived<{ id: ColorMode; label: string }[]>([
    { id: 'theme', label: t('theme') },
    { id: 'original', label: t('original') },
    { id: 'single', label: t('single') },
    { id: 'gradient', label: t('gradient') }
  ]);
  const themes: { id: AppTheme; label: string }[] = [
    { id: 'arctic', label: 'Arctic' },
    { id: 'red', label: 'Red alert' },
    { id: 'ice', label: 'Ice neon' },
    { id: 'fire-ice', label: 'Fire + ice' }
  ];
</script>

<aside>
  <div class="scroll">
    {#if settings.source === 'camera'}
      <label class="field input">
        <span class="display">{t('input').toUpperCase()}</span>
        <select
          value={settings.cameraId}
          disabled={!cameras.length}
          onchange={(e) => pickCamera(e.currentTarget.value)}
        >
          {#if !cameras.length}<option value="">{t('noCameras')}</option>{/if}
          {#each cameras as c, i (c.deviceId)}<option value={c.deviceId}>{c.label || `Camera ${i + 1}`}</option
            >{/each}
        </select>
      </label>
    {/if}

    <Group title={t('render')} bind:open={settings.groups.render}>
      <Slider label={t('columns')} bind:value={settings.columns} min={40} max={1500} onchange={persist} />
      <Slider
        label={t('brightness')}
        bind:value={settings.brightness}
        min={-0.5}
        max={0.5}
        step={0.01}
        format={(v) => (v > 0 ? '+' : '') + v.toFixed(2)}
        onchange={persist}
      />
      <Slider
        label={t('contrast')}
        bind:value={settings.contrast}
        min={0.3}
        max={3}
        step={0.05}
        format={(v) => v.toFixed(2)}
        onchange={persist}
      />
      <Slider
        label={t('gamma')}
        bind:value={settings.gamma}
        min={0.4}
        max={2.5}
        step={0.05}
        format={(v) => v.toFixed(2)}
        onchange={persist}
      />
      <Slider
        label={t('glow')}
        bind:value={settings.glow}
        min={0}
        max={1.5}
        step={0.05}
        format={(v) => Math.round(v * 100) + '%'}
        onchange={persist}
      />
      <Toggle label={t('invert')} bind:checked={settings.invert} onchange={persist} />
      {#if settings.source === 'camera'}
        <Toggle label={t('mirror')} bind:checked={settings.mirror} onchange={persist} />
      {:else}
        <Toggle label={t('mirror')} bind:checked={settings.mirrorMedia} onchange={persist} />
      {/if}
    </Group>

    <Group title={t('characters')} bind:open={settings.groups.characters}>
      <Chips options={charsets} bind:value={settings.charset} onchange={persist} />
      {#if settings.charset === 'custom'}
        <label class="field">
          <span>{t('customChars')}</span>
          <input class="mono" bind:value={settings.customChars} oninput={persist} spellcheck="false" />
        </label>
        <Toggle label={t('sortByDensity')} bind:checked={settings.sortByDensity} onchange={persist} />
      {:else if settings.charset === 'text'}
        <label class="field">
          <span>{t('textSource')}</span>
          <textarea class="mono" rows="5" bind:value={settings.text} oninput={persist} spellcheck="false"
          ></textarea>
          <small>{t('textHint')}</small>
        </label>
      {/if}
      <Toggle label={t('fill')} bind:checked={settings.fill} onchange={persist} />
      {#if settings.fill}<small class="hint">{t('fillHint')}</small>{/if}
      <label class="field">
        <span>{t('font')}</span>
        <select bind:value={settings.font} onchange={persist}>
          {#each FONTS as f (f.id)}<option value={f.id}>{f.label}</option>{/each}
        </select>
      </label>
    </Group>

    <Group title={t('color')} bind:open={settings.groups.color}>
      <Chips options={colorModes} bind:value={settings.colorMode} onchange={persist} />
      {#if settings.colorMode === 'single' || settings.colorMode === 'gradient'}
        <div class="colors">
          <label class="swatch"
            ><input type="color" bind:value={settings.fg} oninput={persist} /><span>{t('foreground')}</span></label
          >
          {#if settings.colorMode === 'gradient'}
            <label class="swatch"
              ><input type="color" bind:value={settings.fg2} oninput={persist} /><span>{t('gradientTo')}</span
              ></label
            >
          {/if}
        </div>
      {/if}
      <div class="colors">
        <label class="swatch"
          ><input type="color" bind:value={settings.bg} oninput={persist} /><span>{t('background')}</span></label
        >
      </div>
    </Group>

    <Group title={t('output')} bind:open={settings.groups.output}>
      <Toggle label={t('recMic')} bind:checked={settings.recMic} onchange={persist} />
      <small class="hint">{t('recMicHint')}</small>
      <div class="btns">
        <button onclick={onsnapshot}>{t('snapshot')}</button>
        <button onclick={oncopy}>{copied ? t('copied') : t('copyText')}</button>
      </div>
      {#if vcam.available}
        {@const state = vcamState()}
        <div class="vcam">
          <div class="vhead">
            <span>{t('virtualCam')}</span>
            <span class="mono tag {state}"
              >{t(state === 'live' ? 'vcamLive' : state === 'ready' ? 'vcamReady' : 'vcamOff')}</span
            >
          </div>
          {#if !vcam.installed}
            <small>{t('vcamInstallHint')}</small>
            <button class="install" disabled={!!vcam.busy} onclick={installVcam}>
              {vcam.busy === 'install' ? t('installing') : t('install')}
            </button>
          {:else}
            <Chips
              label={t('resolution')}
              options={[
                { id: '720', label: '720p' },
                { id: '1080', label: '1080p' }
              ]}
              value={String(vcam.height)}
              onchange={(v) => setVcamResolution(Number(v))}
            />
            <small>{t('vcamHint')}</small>
            <button class="subtle" disabled={!!vcam.busy} onclick={uninstallVcam}>
              {vcam.busy === 'uninstall' ? t('removing') : t('uninstall')}
            </button>
          {/if}
          {#if vcam.error}
            <small class="err">{t(vcam.error === 'cancelled' ? 'vcamCancelled' : 'vcamFailed')}</small>
          {/if}
        </div>
      {/if}
    </Group>

    <Group title={t('settings')} bind:open={settings.groups.app}>
      <Chips
        label={t('appTheme')}
        options={themes}
        bind:value={settings.appTheme}
        onchange={persist}
      />
      <Chips
        label={t('language')}
        options={[
          { id: 'en', label: 'English' },
          { id: 'nl', label: 'Nederlands' }
        ]}
        value={i18n.lang}
        onchange={(v) => setLang(v as 'en' | 'nl')}
      />
      <button
        class="reset"
        onclick={() => {
          resetSettings();
          persist();
        }}>{t('reset')}</button
      >
    </Group>
  </div>
</aside>

<style>
  aside {
    width: 272px;
    background: var(--panel);
    border-left: 1px solid var(--line);
    display: flex;
    flex-direction: column;
    min-height: 0;
  }
  .scroll {
    overflow-y: auto;
    flex: 1;
  }
  .field {
    display: flex;
    flex-direction: column;
    gap: 6px;
    color: var(--text-dim);
    font-size: 12px;
  }
  .field input,
  .field textarea,
  .field select {
    background: var(--bg);
    border: 1px solid var(--line);
    border-radius: var(--radius);
    padding: 6px 8px;
    user-select: text;
    resize: vertical;
  }
  .field select option {
    background: var(--panel);
  }
  .field select:disabled {
    opacity: 0.55;
  }
  .input {
    padding: 12px 14px 14px;
    border-bottom: 1px solid var(--line);
  }
  .input .display {
    letter-spacing: 2px;
    font-size: 11px;
  }
  small {
    color: var(--text-faint);
    font-size: 11px;
    line-height: 1.5;
  }
  .colors {
    display: flex;
    gap: 14px;
    flex-wrap: wrap;
  }
  .swatch {
    display: flex;
    align-items: center;
    gap: 8px;
    color: var(--text-dim);
    font-size: 12px;
    cursor: pointer;
  }
  .swatch input {
    width: 22px;
    height: 22px;
    padding: 0;
    border: 1px solid var(--line-strong);
    border-radius: var(--radius);
    background: none;
    cursor: pointer;
  }
  .swatch input::-webkit-color-swatch-wrapper {
    padding: 2px;
  }
  .swatch input::-webkit-color-swatch {
    border: none;
    border-radius: 2px;
  }
  .btns {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 6px;
  }
  .vcam {
    display: flex;
    flex-direction: column;
    gap: 10px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
  }
  .vhead {
    display: flex;
    justify-content: space-between;
    align-items: center;
    color: var(--text-dim);
    font-size: 12px;
  }
  .tag {
    font-size: 10px;
    letter-spacing: 0.5px;
    border: 1px solid var(--line);
    color: var(--text-faint);
    padding: 1px 6px;
    border-radius: var(--radius);
    transition: color var(--dur) var(--ease), border-color var(--dur) var(--ease);
  }
  .tag.ready {
    color: var(--accent);
    border-color: color-mix(in srgb, var(--accent) 45%, transparent);
  }
  .tag.live {
    color: var(--live);
    border-color: color-mix(in srgb, var(--live) 55%, transparent);
    box-shadow: var(--glow-live);
  }
  .install {
    color: var(--accent);
    border-color: var(--accent);
    background: var(--accent-soft);
  }
  .subtle {
    color: var(--text-faint);
    background: none;
    border-color: transparent;
    align-self: flex-start;
    padding-left: 0;
  }
  .subtle:hover:not(:disabled) {
    color: var(--text-dim);
  }
  button:disabled {
    opacity: 0.55;
    cursor: default;
  }
  .err {
    color: var(--live);
  }
  .reset {
    color: var(--text-dim);
  }
</style>
