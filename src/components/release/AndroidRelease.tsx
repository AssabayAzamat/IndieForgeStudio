import React, { useEffect, useRef, useState } from 'react';
import { CloudUpload, Download, KeyRound, Smartphone } from 'lucide-react';
import qrcode from 'qrcode-generator';
import type { GameProject } from '../../types/game';
import type { TranslationStrings } from '../../i18n/translations';
import { tl } from '../../i18n/extra';
import { androidIcons, packageIdIssue, suggestPackageId } from '../../utils/androidExport';
import { buildAppGameHtml, slugify } from '../../utils/webExport';

// Release → Android: install on my phone (test APK by QR), APK for other stores, AAB for Google Play.
// The editor never needs Java / Android Studio: the shell is prebuilt, packaging + signing run in the main process.

interface Props {
  project: GameProject;
  t: TranslationStrings;
  buildVersion: string;
  compressImages: boolean;
  onProjectChange?: (updater: (p: GameProject) => GameProject) => void;
  onStatus: (text: string | null) => void;
  onQr: (qr: { urls: string[]; svg: string; title: string; hint: string } | null) => void;
}

interface KeyState {
  path: string;
  sha256?: string;
  commonName?: string;
  encrypted?: boolean;
}

const input = 'w-full rounded-lg border border-[#242d3d] bg-[#161c2a] px-2.5 py-1.5 text-white';

function installPage(title: string, ru: boolean): string {
  const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title></head><body style="margin:0;background:#0b0f17;color:#e2e8f0;font-family:system-ui,sans-serif;padding:28px;line-height:1.5">
<h2 style="margin:0 0 12px">${esc(title)}</h2>
<a href="{apk}" download style="display:block;text-align:center;background:#63c74d;color:#0b0f17;font-weight:700;padding:16px;border-radius:14px;text-decoration:none;font-size:18px">${ru ? 'Скачать и установить' : 'Download and install'}</a>
<p style="font-size:14px;color:#94a3b8">${ru
    ? 'Это тестовая сборка. Android спросит разрешение устанавливать приложения из браузера — разрешите. Google Play Защита может предупредить о неизвестном разработчике: нажмите «Всё равно установить».'
    : 'This is a test build. Android will ask to allow installing apps from the browser — allow it. Google Play Protect may warn about an unknown developer: tap "Install anyway".'}</p>
</body></html>`;
}

export const AndroidRelease: React.FC<Props> = ({ project, t, buildVersion, compressImages, onProjectChange, onStatus, onQr }) => {
  const api = window.indieForgeAPI;
  const [packageId, setPackageId] = useState(project.androidPackageId || suggestPackageId(project));
  const [versionCode, setVersionCode] = useState<number>(project.androidVersionCode || 1);
  const [key, setKey] = useState<KeyState | null>(project.androidKeyPath ? { path: project.androidKeyPath } : null);
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: '', org: '', pass: '', pass2: '' });
  const listing = project.storeListing || {};
  const [sa, setSa] = useState<{ path: string; email?: string } | null>(listing.googlePlayServiceAccountPath ? { path: listing.googlePlayServiceAccountPath } : null);
  const [track, setTrack] = useState<'internal' | 'alpha' | 'beta' | 'production'>(listing.googlePlayTrack || 'internal');
  const [publishNow, setPublishNow] = useState(false);
  const [notes, setNotes] = useState('');
  // progress events and the final answer travel separately over IPC: ignore late progress once a run is over
  const uploading = useRef(false);
  const issue = packageIdIssue(packageId, tl);
  const orientation = (project.uiSettings?.mobileOrientation || 'landscape') === 'any' ? 'any' : 'landscape';
  const ru = (project.gameLanguage || 'ru') === 'ru';

  useEffect(() => {
    if (project.androidKeyPath && api?.androidKeyInfo) {
      api.androidKeyInfo(project.androidKeyPath).then((r) => {
        if (r.ok) setKey({ path: r.path!, sha256: r.sha256, commonName: r.commonName, encrypted: r.encrypted });
        else setKey(null);
      });
    }
  }, [project.androidKeyPath, api]);

  const save = (patch: Partial<GameProject>) => onProjectChange?.((p) => ({ ...p, ...patch }));
  const saveListing = (patch: Partial<NonNullable<GameProject['storeListing']>>) => onProjectChange?.((p) => ({ ...p, storeListing: { ...(p.storeListing || {}), ...patch } }));

  useEffect(() => {
    if (sa && !sa.email && api?.serviceAccountInfo) api.serviceAccountInfo(sa.path).then((r) => setSa(r.ok ? { path: r.path!, email: r.email } : null));
  }, [sa, api]);
  useEffect(() => api?.onPublishProgress?.((e) => {
    if (!uploading.current) return;
    const steps: Record<string, string> = {
      token: tl('Вход в Google…', 'Signing in to Google…'),
      edit: tl('Открываю правку в Play Console…', 'Opening an edit in Play Console…'),
      upload: tl('Загружаю AAB…', 'Uploading the AAB…'),
      track: tl('Создаю выпуск на треке…', 'Creating the release on the track…'),
      commit: tl('Сохраняю…', 'Saving…'),
    };
    onStatus(`${steps[e.step] || e.step}${e.info ? ' ' + e.info : ''}`);
  }), [api]);

  if (!api?.androidBuild) {
    return <p className="text-[11px] text-slate-500">{tl('Сборка для Android работает в установленном редакторе.', 'Android builds work in the installed editor.')}</p>;
  }

  const errorText = (e?: string) =>
    e === 'WRONG_PASSWORD' ? tl('Неверный пароль ключа', 'Wrong key password')
      : e === 'NO_KEY' ? tl('Сначала создайте или выберите ключ подписи', 'Create or choose a signing key first')
        : e === 'PLAY:NO_PERMISSION' ? tl('Google Play: у сервисного аккаунта нет доступа. Play Console → Пользователи и разрешения → пригласите его почту с правом «Выпуск».', 'Google Play: the service account has no access. Play Console → Users and permissions → invite its e-mail with release rights.')
        : e === 'PLAY:NO_APP' ? tl('Google Play: приложение с таким ID не найдено. Создайте его в Play Console и первый раз загрузите AAB вручную.', 'Google Play: no app with this id. Create it in Play Console and upload the first AAB by hand.')
        : e === 'PLAY:VERSION_USED' ? tl('Google Play: этот versionCode уже загружен. Увеличьте его и повторите.', 'Google Play: this versionCode was already uploaded. Increase it and retry.')
        : e === 'PLAY:DRAFT_ONLY' ? tl('Google Play: приложение ещё не опубликовано — можно загружать только черновик. Снимите галочку «Сразу выпустить».', 'Google Play: the app is not published yet — only drafts are allowed. Untick "Release right away".')
        : e === 'PLAY:BAD_KEY' ? tl('Google Play: ключ сервисного аккаунта не принят (отозван или неверный файл).', 'Google Play: the service account key was rejected (revoked or wrong file).')
        : e === 'PLAY:NOT_SERVICE_ACCOUNT' || e === 'NOT_SERVICE_ACCOUNT' ? tl('Это не ключ сервисного аккаунта Google (JSON).', 'This is not a Google service account key (JSON).')
        : e || tl('Не удалось собрать', 'Build failed');

  const build = async (kind: 'apk' | 'aab', test: boolean, upload = false) => {
    if (busy || issue) return;
    if (!test && !key) { onStatus(errorText('NO_KEY')); return; }
    setBusy(true);
    uploading.current = upload;
    onStatus(tl('Собираю…', 'Building…'));
    try {
      const { html } = await buildAppGameHtml({ ...project, buildVersion }, t, compressImages);
      const icons = await androidIcons(project);
      const res = await api.androidBuild!({
        kind, html, title: (project.title || 'Game').trim(), slug: slugify(project.title || 'game'), packageId,
        versionCode, versionName: buildVersion || '1.0', orientation, icons, test,
        keyPath: key?.path, password, installPage: installPage(project.title || 'Game', ru),
        upload: upload && sa ? { serviceAccountPath: sa.path, track, status: publishNow ? 'completed' : 'draft', releaseNotes: notes.trim() || undefined, language: ru ? 'ru-RU' : 'en-US' } : undefined,
      });
      uploading.current = false;
      if (!res.ok) { onStatus(res.canceled ? null : `${errorText(res.error)}${res.detail ? ` (${res.detail.slice(0, 160)})` : ''}`); return; }
      if (res.uploaded) {
        onStatus(tl('Загружено в Google Play: трек «{0}», versionCode {1}. Проверьте выпуск в Play Console.', 'Uploaded to Google Play: track "{0}", versionCode {1}. Check the release in Play Console.').replace('{0}', res.uploaded.track).replace('{1}', String(res.uploaded.versionCode)));
        const next = versionCode + 1;
        setVersionCode(next);
        save({ androidVersionCode: next, androidPackageId: packageId });
        return;
      }
      const mb = res.bytes ? ` (${(res.bytes / 1048576).toFixed(1)} MB)` : '';
      if (test && res.urls?.length) {
        const qr = qrcode(0, 'M');
        qr.addData(res.urls[0]);
        qr.make();
        onStatus(null);
        onQr({
          urls: res.urls,
          svg: qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true }),
          title: tl('Установка на Android-телефон', 'Install on an Android phone'),
          hint: tl(
            'Наведите камеру телефона на код, откроется страница со ссылкой «Скачать и установить». Телефон и компьютер должны быть в одной Wi-Fi сети. Тестовая сборка подписана временным ключом: для Google Play используйте AAB.',
            'Point the phone camera at the code: a page with "Download and install" opens. The phone and this computer must be on the same Wi-Fi. The test build uses a temporary key: use the AAB for Google Play.',
          ),
        });
        return;
      }
      onStatus(`${kind === 'aab' ? tl('AAB для Google Play сохранён', 'AAB for Google Play saved') : tl('APK сохранён', 'APK saved')}: ${res.filePath}${mb}`);
      if (kind === 'aab') {
        // Google Play refuses an upload whose versionCode is not higher than the previous one
        const next = versionCode + 1;
        setVersionCode(next);
        save({ androidVersionCode: next, androidPackageId: packageId });
      }
    } finally {
      uploading.current = false;
      setBusy(false);
    }
  };

  const createKey = async () => {
    if (form.pass.length < 6 || form.pass !== form.pass2) return;
    const r = await api.androidCreateKey!({ commonName: form.name || 'Game developer', organization: form.org, password: form.pass, suggestedName: slugify(project.title || 'game') });
    if (r.ok) {
      setKey({ path: r.path!, sha256: r.sha256, commonName: r.commonName, encrypted: r.encrypted });
      setPassword(form.pass);
      save({ androidKeyPath: r.path });
      setCreating(false);
      onStatus(tl('Ключ создан. Сохраните копию файла ключа и пароль в надёжном месте!', 'Key created. Keep a copy of the key file and the password somewhere safe!'));
    } else if (r.error) onStatus(r.error);
  };

  const pickKey = async () => {
    const r = await api.androidPickKey!();
    if (r.ok) { setKey({ path: r.path!, sha256: r.sha256, commonName: r.commonName, encrypted: r.encrypted }); save({ androidKeyPath: r.path }); }
    else if (r.error) onStatus(r.error);
  };

  return (
    <div className="space-y-2" data-android-release>
      <div className="grid grid-cols-[1fr_88px] gap-2 text-[11px]">
        <label className="space-y-1">
          <span className="text-slate-400">{tl('ID приложения', 'Application id')}</span>
          <input
            data-android-package
            value={packageId}
            onChange={(e) => setPackageId(e.target.value.trim())}
            onBlur={() => !issue && save({ androidPackageId: packageId })}
            className={`${input} font-mono ${issue ? 'border-rose-500/60' : ''}`}
          />
        </label>
        <label className="space-y-1">
          <span className="text-slate-400" title={tl('Растёт с каждой загрузкой в Google Play', 'Grows with every Google Play upload')}>versionCode</span>
          <input
            data-android-version-code
            type="number"
            min={1}
            value={versionCode}
            onChange={(e) => setVersionCode(Math.max(1, Number(e.target.value) || 1))}
            onBlur={() => save({ androidVersionCode: versionCode })}
            className={input}
          />
        </label>
      </div>
      {issue && <div className="text-[10px] text-rose-300">{issue}</div>}

      <button
        data-android-test
        onClick={() => build('apk', true)}
        disabled={busy || !!issue}
        className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-[#63c74d]/50 bg-[#63c74d]/15 px-4 py-2.5 text-xs font-bold text-white hover:bg-[#63c74d]/30 disabled:opacity-60 cursor-pointer"
      >
        <Smartphone className="h-4 w-4 text-[#63c74d]" />
        {busy ? '...' : tl('Установить на свой Android-телефон', 'Install on my Android phone')}
      </button>

      <div className="rounded-lg border border-[#242d3d] bg-[#0f141f] p-2.5 space-y-2 text-[11px]" data-android-key>
        <div className="flex items-center gap-1.5 font-semibold text-slate-200">
          <KeyRound className="h-3.5 w-3.5 text-[#feae34]" />
          {tl('Ключ подписи', 'Signing key')}
        </div>
        {key ? (
          <div className="text-slate-400 space-y-0.5">
            <div className="truncate" title={key.path}>📄 {key.path.split(/[\\/]/).pop()} {key.commonName ? `· ${key.commonName}` : ''}</div>
            {key.sha256 && <div className="font-mono text-[9px] text-slate-500 truncate" title={key.sha256}>SHA-256 {key.sha256}</div>}
          </div>
        ) : (
          <div className="text-slate-500">{tl('Нужен для APK и Google Play. Один ключ на игру: без него нельзя выпустить обновление.', 'Needed for APKs and Google Play. One key per game: updates are impossible without it.')}</div>
        )}
        {creating ? (
          <div className="space-y-1.5" data-android-key-form>
            <input placeholder={tl('Ваше имя или ник', 'Your name or nickname')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} className={input} />
            <input placeholder={tl('Студия (необязательно)', 'Studio (optional)')} value={form.org} onChange={(e) => setForm({ ...form, org: e.target.value })} className={input} />
            <input type="password" placeholder={tl('Пароль (от 6 символов)', 'Password (6+ characters)')} value={form.pass} onChange={(e) => setForm({ ...form, pass: e.target.value })} className={input} />
            <input type="password" placeholder={tl('Пароль ещё раз', 'Password again')} value={form.pass2} onChange={(e) => setForm({ ...form, pass2: e.target.value })} className={input} />
            {form.pass2 && form.pass !== form.pass2 && <div className="text-rose-300 text-[10px]">{tl('Пароли не совпадают', 'Passwords do not match')}</div>}
            <p className="text-[10px] leading-relaxed text-[#fee761]">
              {tl(
                'Сохраните файл ключа и пароль в двух местах (например, флешка и облако). Потеряете ключ — Google Play позволит сменить его только через поддержку.',
                'Keep the key file and password in two places (e.g. a USB stick and cloud storage). If you lose the key, Google Play lets you replace it only via support.',
              )}
            </p>
            <div className="flex gap-2">
              <button onClick={createKey} disabled={form.pass.length < 6 || form.pass !== form.pass2} className="flex-1 rounded-lg bg-[#feae34] px-2 py-1.5 font-bold text-slate-950 disabled:opacity-50 cursor-pointer">{tl('Создать и сохранить', 'Create and save')}</button>
              <button onClick={() => setCreating(false)} className="rounded-lg border border-[#242d3d] px-2 py-1.5 text-slate-300 cursor-pointer">{tl('Отмена', 'Cancel')}</button>
            </div>
          </div>
        ) : (
          <div className="flex gap-2">
            <button data-android-create-key onClick={() => setCreating(true)} className="flex-1 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1.5 text-slate-200 hover:bg-[#1f2738] cursor-pointer">{tl('Создать ключ', 'Create a key')}</button>
            <button onClick={pickKey} className="flex-1 rounded-lg border border-[#242d3d] bg-[#161c2a] px-2 py-1.5 text-slate-200 hover:bg-[#1f2738] cursor-pointer">{tl('Выбрать файл ключа…', 'Choose key file…')}</button>
          </div>
        )}
        {key && !creating && (
          <>
            {key.encrypted !== false && (
              <input type="password" data-android-key-password placeholder={tl('Пароль ключа', 'Key password')} value={password} onChange={(e) => setPassword(e.target.value)} className={input} />
            )}
            <button onClick={() => api.androidExportCertificate?.(key.path)} className="text-[10px] text-slate-400 underline cursor-pointer">
              {tl('Сохранить сертификат (.pem) для Google Play', 'Save certificate (.pem) for Google Play')}
            </button>
          </>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          data-android-apk
          onClick={() => build('apk', false)}
          disabled={busy || !!issue || !key}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[#242d3d] bg-[#161c2a] px-2 py-2 text-[11px] font-bold text-white hover:bg-[#1f2738] disabled:opacity-50 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" /> APK
        </button>
        <button
          data-android-aab
          onClick={() => build('aab', false)}
          disabled={busy || !!issue || !key}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[#63c74d] px-2 py-2 text-[11px] font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer"
        >
          <Download className="h-3.5 w-3.5" /> {tl('AAB для Google Play', 'AAB for Google Play')}
        </button>
      </div>
      <div className="rounded-lg border border-[#242d3d] bg-[#0b0f17] p-2 space-y-1.5" data-play-upload>
        <div className="text-[11px] font-semibold text-slate-200">{tl('Загрузить в Google Play одной кнопкой', 'Upload to Google Play in one click')}</div>
        <div className="flex items-center gap-2 text-[11px]">
          <button data-play-pick onClick={async () => { const r = await api.pickServiceAccount?.(); if (r?.ok) { setSa({ path: r.path!, email: r.email }); saveListing({ googlePlayServiceAccountPath: r.path }); } else if (r && !r.canceled) onStatus(errorText(r.error)); }}
            className="rounded-lg border border-[#242d3d] px-2 py-1 text-slate-200 hover:bg-[#1f2738] cursor-pointer">
            {sa ? tl('Другой ключ…', 'Another key…') : tl('Ключ сервисного аккаунта (.json)…', 'Service account key (.json)…')}
          </button>
          {sa && <span className="truncate text-slate-400" title={sa.path} data-play-account>{sa.email || sa.path.split(/[\\/]/).pop()}</span>}
        </div>
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <span>{tl('Трек', 'Track')}</span>
          <select data-play-track value={track} onChange={(e) => { const v = e.target.value as typeof track; setTrack(v); saveListing({ googlePlayTrack: v }); }} className="rounded border border-[#242d3d] bg-[#131823] px-1.5 py-0.5 text-slate-200">
            <option value="internal">{tl('Внутреннее тестирование', 'Internal testing')}</option>
            <option value="alpha">{tl('Закрытое (alpha)', 'Closed (alpha)')}</option>
            <option value="beta">{tl('Открытое (beta)', 'Open (beta)')}</option>
            <option value="production">{tl('Рабочая версия', 'Production')}</option>
          </select>
          <label className="flex items-center gap-1 cursor-pointer"><input type="checkbox" checked={publishNow} onChange={(e) => setPublishNow(e.target.checked)} />{tl('Сразу выпустить', 'Release right away')}</label>
        </div>
        <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} maxLength={500} placeholder={tl('Что нового (необязательно, до 500 символов)', "What's new (optional, up to 500 characters)")}
          className="w-full rounded border border-[#242d3d] bg-[#131823] px-2 py-1 text-[11px] text-slate-200" />
        <button data-play-upload-go onClick={() => build('aab', false, true)} disabled={busy || !!issue || !key || !sa}
          className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg bg-[#63c74d] px-2 py-1.5 text-[11px] font-bold text-slate-950 hover:brightness-110 disabled:opacity-50 cursor-pointer">
          <CloudUpload className="h-3.5 w-3.5" /> {tl('Собрать AAB и загрузить', 'Build the AAB and upload')}
        </button>
        <p className="text-[10px] leading-relaxed text-slate-500">
          {tl('Ключ: Google Cloud → IAM → Сервисные аккаунты → Ключи → JSON; затем Play Console → Пользователи и разрешения → пригласите почту аккаунта. Первый AAB нового приложения загрузите вручную, дальше — отсюда. Без «Сразу выпустить» выпуск остаётся черновиком в Play Console.',
            'Key: Google Cloud → IAM → Service accounts → Keys → JSON; then Play Console → Users and permissions → invite the account e-mail. Upload the first AAB of a new app by hand, then use this button. Without "Release right away" the release stays a draft in Play Console.')}
        </p>
      </div>
      <p className="text-[10px] leading-relaxed text-slate-500">
        {tl(
          'AAB загружается в Play Console → «Тестирование» → «Внутреннее тестирование». Оставьте включённой подпись приложений Google Play: ваш ключ станет ключом загрузки. APK — для RuStore, Galaxy Store, itch.io и прямой установки.',
          'Upload the AAB in Play Console → Testing → Internal testing. Keep Play App Signing on: your key becomes the upload key. APK is for other stores, itch.io and direct installs.',
        )}
      </p>
    </div>
  );
};
