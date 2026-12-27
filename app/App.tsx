import Ionicons from '@expo/vector-icons/Ionicons';
// Yalnızca kullanılan ağırlıklar alınır; paket kökünden almak tüm ağırlıkları uygulamaya ekler.
import { Barlow_400Regular } from '@expo-google-fonts/barlow/400Regular';
import { Barlow_500Medium } from '@expo-google-fonts/barlow/500Medium';
import { Barlow_600SemiBold } from '@expo-google-fonts/barlow/600SemiBold';
import { useFonts } from 'expo-font';
import * as Haptics from 'expo-haptics';
import { useKeepAwake } from 'expo-keep-awake';
import { LinearGradient } from 'expo-linear-gradient';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Alert,
  ActivityIndicator,
  AppState,
  Animated,
  Linking,
  PanResponder,
  PermissionsAndroid,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaProvider, useSafeAreaInsets } from 'react-native-safe-area-context';
import { CamlinkEngine, CamlinkPreview } from './modules/camlink-engine';
import { movedHost } from './src/beacon';
import { QrScanner, SettingsSheet, SetupSheet } from './src/components/Sheets';
import { Btn, IconBtn, ToastHost } from './src/components/ui';
import { pairDesktop, setLive, startDesktopLink, stopDesktopLink, useDesktopLink } from './src/desktopLink';
import { startDiscovery, stopDiscovery, useDiscovery } from './src/discovery';
import { applyCameraPrefs, control, useEngineBridge } from './src/engine';
import { lensButtonLabels } from './src/lenses';
import type { CamlinkPair } from './src/pair';
import { useApp } from './src/store';
import { colors, font, radius, withAlpha } from './src/theme';

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    Barlow_400Regular,
    Barlow_500Medium,
    Barlow_600SemiBold,
  });
  return (
    <SafeAreaProvider>
      <StatusBar style="light" hidden />
      {fontsLoaded || fontError ? <Root /> : <View style={styles.root} />}
      <ToastHost />
    </SafeAreaProvider>
  );
}

type Perm = 'checking' | 'granted' | 'denied';

async function requestPermissions(): Promise<Perm> {
  if (Platform.OS !== 'android') return 'granted';
  const r = await PermissionsAndroid.requestMultiple([
    PermissionsAndroid.PERMISSIONS.CAMERA,
    PermissionsAndroid.PERMISSIONS.RECORD_AUDIO,
    // Android 13+: arka planda yayın bildirimi (reddedilse de yayın sürer, yalnız bildirim görünmez).
    ...(Number(Platform.Version) >= 33 ? [PermissionsAndroid.PERMISSIONS.POST_NOTIFICATIONS] : []),
  ]);
  useApp.setState({ micOk: r[PermissionsAndroid.PERMISSIONS.RECORD_AUDIO] === PermissionsAndroid.RESULTS.GRANTED });
  return r[PermissionsAndroid.PERMISSIONS.CAMERA] === PermissionsAndroid.RESULTS.GRANTED ? 'granted' : 'denied';
}

/** QR okuyucu (expo-camera) kapandıktan sonra kameranın serbest kalması için beklenen süre; önizleme ve yayın ancak sonra açılır. */
const CAM_HANDOFF_MS = 500;

function Root() {
  useKeepAwake('camlink');
  useEngineBridge();
  const loaded = useApp((s) => s.loaded);
  const pcHost = useApp((s) => s.pcHost);
  const ctlPort = useApp((s) => s.ctlPort);
  const desktopHost = useApp((s) => (s.targetKind === 'webcam' ? s.pcHost : ''));
  const [perm, setPerm] = useState<Perm>('checking');
  const [sheet, setSheet] = useState<'setup' | 'settings' | null>(null);
  const [scanning, setScanning] = useState(false);
  const [pairing, setPairing] = useState(false);
  const targetKind = useApp((s) => s.targetKind);
  const streamActive = useApp((s) => s.state !== 'idle' && s.state !== 'failed');
  // Android'de Modal görünmez olunca hemen kaldırılır; önizleme aynı karede açılırsa kamera henüz QR okuyucudadır.
  // Okuyucu kapandıktan sonra CAM_HANDOFF_MS boyunca önizleme açılmaz, okunan eşleşme de o zaman uygulanır.
  const scannerOpen = scanning || pairing;
  const [camHold, setCamHold] = useState(false);
  const [pendingPair, setPendingPair] = useState<CamlinkPair | null>(null);
  useEffect(() => {
    if (scannerOpen) {
      setCamHold(true);
      return;
    }
    const t = setTimeout(() => setCamHold(false), CAM_HANDOFF_MS);
    return () => clearTimeout(t);
  }, [scannerOpen]);
  const cameraFree = !scannerOpen && !camHold;
  useEffect(() => {
    if (!cameraFree || !pendingPair) return;
    // Kart, eşleşme kaydedilene dek gizli kalsın diye bekleyen eşleşme ancak bittikten sonra silinir.
    void pairDesktop(pendingPair).finally(() => setPendingPair(null));
  }, [cameraFree, pendingPair]);
  // Ekrana çiziliyorsa önündeyiz; ilk değişim olayı dinleyiciden önce gelirse kaçırılmasın (arama da açılışta koşulsuz başlar).
  const [active, setActive] = useState(true);

  useEffect(() => {
    void useApp.getState().load();
    void requestPermissions().then(setPerm);
    // Bilgisayarlar UDP duyurusuyla ve USB yoklamasıyla bulunur; uygulama önündeyken aranır.
    startDiscovery();
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') {
        setActive(true);
        startDiscovery();
        return;
      }
      // Yayın sürüyorsa (ekran kapandı, başka uygulamaya geçildi) arama ve masaüstü kanalı açık kalır: ön plan hizmeti
      // kamerayı ve JS zamanlayıcılarını canlı tutar. Yayın yoksa ikisi de kapanır, masaüstü yuvayı hemen bırakır.
      const s = useApp.getState().state;
      if (s !== 'idle' && s !== 'failed') return;
      setActive(false);
      stopDiscovery();
    });
    return () => {
      sub.remove();
      stopDiscovery();
    };
  }, []);

  // Kayıtlı CamLink masaüstüne kendiliğinden bağlan; yayın masaüstü "hoş geldin" deyince başlar.
  // Uygulama yayın yokken arkaya geçerse kanal kapanır, öne gelince yeniden kurulur.
  useEffect(() => {
    if (!loaded || perm !== 'granted' || !active || !desktopHost) return;
    startDesktopLink(desktopHost, ctlPort);
    return stopDesktopLink;
  }, [loaded, perm, active, desktopHost, ctlPort]);

  // Bilgisayarın IP adresi değişirse (ör. modem yeniden başladı) aynı hedef yeni adresiyle güncellenir.
  useEffect(
    () =>
      useDiscovery.subscribe(({ targets }) => {
        const s = useApp.getState();
        if (s.targetKind === 'manual' || !s.targetPcName) return;
        const host = movedHost(targets, { kind: s.targetKind, host: s.pcHost, pcName: s.targetPcName, port: s.srtPort });
        if (host) s.save({ pcHost: host });
      }),
    [],
  );

  if (!loaded || perm === 'checking') {
    return (
      <View style={[styles.root, styles.center]}>
        <ActivityIndicator color={colors.accent} size="large" />
      </View>
    );
  }

  if (perm === 'denied') {
    return (
      <View style={[styles.root, styles.center, { padding: 32, gap: 16 }]}>
        <Ionicons name="videocam-off" size={48} color={colors.textMuted} />
        <Text style={styles.gateTitle}>Kamera izni gerekiyor</Text>
        <Text style={styles.gateText}>CamLink, kamerayı bilgisayara göndermek için bu izne ihtiyaç duyar.</Text>
        <Btn title="Tekrar iste" onPress={() => void requestPermissions().then(setPerm)} />
        <Btn title="Ayarları aç" variant="ghost" onPress={() => void Linking.openSettings()} />
      </View>
    );
  }

  const pair = () => setPairing(true);

  return (
    <View style={styles.root}>
      {/* QR okunurken kamerayı tarayıcıya bırakmak için önizlemeyi kaldır. */}
      {cameraFree ? <CameraStage /> : <View style={StyleSheet.absoluteFill} />}
      <TallyFrame />
      {/* Hedef yoksa büyük kart; eski OBS/elle hedefte (güncelleme sonrası) yayın yokken destenin üstünde küçük kart:
          "QR okut" her durumda tek dokunuş. */}
      <Overlay
        onSettings={() => setSheet('settings')}
        onPair={pair}
        pairHint={!pairing && !pendingPair && !!pcHost && targetKind !== 'webcam' && !streamActive}
      />
      {!pairing && !pendingPair && !pcHost ? <PairCard onPress={pair} /> : null}
      <SetupSheet visible={sheet === 'setup'} onClose={() => setSheet(null)} onScanningChange={setScanning} onDesktopQr={setPendingPair} />
      <SettingsSheet visible={sheet === 'settings'} onClose={() => setSheet(null)} onOpenSetup={() => setSheet('setup')} />
      <QrScanner
        desktopOnly
        visible={pairing}
        onClose={() => setPairing(false)}
        onResult={(r) => {
          setPairing(false);
          if ('ctl' in r) setPendingPair(r);
        }}
      />
    </View>
  );
}

/** İlk açılış (ya da "Bağlantıyı kes"ten sonra): tek büyük eylem. */
function PairCard({ onPress, compact }: { onPress: () => void; compact?: boolean }) {
  const label = 'Bilgisayara bağlan. Bilgisayardaki CamLink QR kodunu okut';
  if (compact) {
    return (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.pairCompact, pressed && styles.pressed]}>
        <Ionicons name="qr-code" size={18} color="#fff" />
        <Text style={styles.pairBtnText}>Bilgisayara bağlan</Text>
      </Pressable>
    );
  }
  return (
    <View style={[StyleSheet.absoluteFill, styles.center, { padding: 24 }]} pointerEvents="box-none">
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label} style={({ pressed }) => [styles.pairCard, pressed && styles.pressed]}>
        <Text style={styles.pairTitle}>Bilgisayara bağlan</Text>
        <Text style={styles.pairSub}>Bilgisayarında CamLink'i aç, ekrandaki QR kodu okut.</Text>
        <View style={styles.pairBtn}>
          <Ionicons name="qr-code" size={20} color="#fff" />
          <Text style={styles.pairBtnText}>QR kodu okut</Text>
        </View>
      </Pressable>
    </View>
  );
}

// ---------- Kamera ve parmakla yakınlaştırma ----------

function CameraStage() {
  const { width, height } = useWindowDimensions();
  const pinch = useRef<{ dist: number; zoom: number } | null>(null);
  const lastSent = useRef(0);

  useEffect(() => {
    // Önizleme açılınca kayıtlı efekt ve aynayı uygula.
    const t = setTimeout(() => void applyCameraPrefs(), 600);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    // Ekran dönünce ikinci kamera yerleşimini güncelle.
    void CamlinkEngine.relayout().catch(() => {});
  }, [width, height]);

  const responder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2,
        onMoveShouldSetPanResponder: (e) => e.nativeEvent.touches.length === 2,
        onPanResponderMove: (e) => {
          const t = e.nativeEvent.touches;
          if (t.length !== 2) return;
          const d = Math.hypot(t[0].pageX - t[1].pageX, t[0].pageY - t[1].pageY);
          const cam = useApp.getState().camera;
          if (!pinch.current) {
            pinch.current = { dist: d, zoom: cam?.zoom ?? 1 };
            return;
          }
          const now = Date.now();
          if (now - lastSent.current < 33) return;
          lastSent.current = now;
          const z = Math.max(cam?.zoomMin ?? 1, Math.min(cam?.zoomMax ?? 8, pinch.current.zoom * (d / pinch.current.dist)));
          useApp.setState((s) => (s.camera ? { camera: { ...s.camera, zoom: z } } : {}));
          void CamlinkEngine.setZoom(z, false);
        },
        onPanResponderRelease: () => (pinch.current = null),
        onPanResponderTerminate: () => (pinch.current = null),
      }),
    [],
  );

  return (
    <View style={StyleSheet.absoluteFill} {...responder.panHandlers}>
      <CamlinkPreview style={StyleSheet.absoluteFill} />
    </View>
  );
}

/** Yayın kameralarındaki tally ışığı: canlıyken görüntünün çevresi kırmızı yanar. */
function TallyFrame() {
  const state = useApp((s) => s.state);
  if (state === 'idle' || state === 'failed') return null;
  const live = state === 'live';
  return (
    <View
      pointerEvents="none"
      style={[StyleSheet.absoluteFill, { borderWidth: live ? 3 : 2, borderColor: live ? colors.live : withAlpha(colors.warning, 0.8) }]}
    />
  );
}

// ---------- Ana ekran (sade): durum hapı, ayar düğmesi, lens seçimi, üç büyük düğme ----------
// Efektler, çift kamera, fener ve ayna Ayarlar'da; yakınlaştırma parmakla (masaüstü de yönetir).

function Overlay({ onSettings, onPair, pairHint }: { onSettings: () => void; onPair: () => void; pairHint: boolean }) {
  const insets = useSafeAreaInsets();
  const [dim, setDim] = useState(false);
  const { width, height } = useWindowDimensions();
  const landscape = width > height;

  if (dim) return <DimScreen onWake={() => setDim(false)} />;

  return (
    <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
      {/* Parlak görüntüde de düğmeler okunsun diye denetimlerin arkası hafifçe kararır. */}
      <LinearGradient
        pointerEvents="none"
        colors={['rgba(0,0,0,0)', 'rgba(0,0,0,0.6)']}
        start={landscape ? { x: 0, y: 0 } : undefined}
        end={landscape ? { x: 1, y: 0 } : undefined}
        style={landscape ? styles.shadeRight : styles.shadeBottom}
      />
      <View
        style={[styles.topBar, { paddingTop: insets.top + 10, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]}
        pointerEvents="box-none"
      >
        <View style={styles.topLeft} pointerEvents="box-none">
          <StatusPill onSettings={onSettings} onPair={onPair} />
          <LinkBanner />
          {pairHint ? <PairCard compact onPress={onPair} /> : null}
        </View>
        <IconBtn icon="settings-outline" label="Ayarlar" overlay onPress={onSettings} />
      </View>

      {/* Dikeyde altta bir satır; yatayda sağ kenarda (çentik tarafı dahil güvenli alanın içinde) bir sütun. */}
      <View
        style={
          landscape
            ? [styles.sideColumn, { right: insets.right + 12, top: insets.top + 64, bottom: insets.bottom + 12 }]
            : [styles.bottomStack, { paddingBottom: insets.bottom + 16, paddingLeft: insets.left + 12, paddingRight: insets.right + 12 }]
        }
        pointerEvents="box-none"
      >
        <LensChips vertical={landscape} />
        <MainButtons vertical={landscape} onDim={() => setDim(true)} onPair={onPair} />
      </View>
    </View>
  );
}

/** Masaüstüne ulaşılamıyorsa ya da başka telefon bağlıysa tek cümle (durum hapının altında); arkada sessizce yeniden denenir. */
function LinkBanner() {
  const desktop = useApp((s) => s.targetKind === 'webcam' && !!s.pcHost);
  const busy = useDesktopLink((l) => l.busy);
  const notFound = useDesktopLink((l) => l.notFound);
  if (!desktop || (!busy && !notFound)) return null;
  return (
    <View style={styles.banner} pointerEvents="none" accessibilityLiveRegion="polite">
      <Ionicons name={busy ? 'phone-portrait-outline' : 'desktop-outline'} size={18} color={colors.warning} />
      <Text style={styles.bannerText}>{busy ? 'Bu bilgisayarda başka bir telefon bağlı' : 'Bilgisayarda CamLink açık mı? Aranıyor…'}</Text>
    </View>
  );
}

/** Tek durum hapı. Hedef yoksa dokununca QR okuyucu açılır, varsa Ayarlar. */
function StatusPill({ onSettings, onPair }: { onSettings: () => void; onPair: () => void }) {
  const state = useApp((s) => s.state);
  const stats = useApp((s) => s.stats);
  const host = useApp((s) => s.pcHost);
  const targetKind = useApp((s) => s.targetKind);
  const targetLabel = useApp((s) => s.targetLabel);
  const targetPc = useApp((s) => s.targetPcName);
  const link = useDesktopLink();
  const live = state === 'live';
  const trying = state === 'connecting' || state === 'retrying';

  let text: string;
  let color: string = colors.warning;
  let blink = false;
  let onPress = onSettings;
  if (!host) {
    text = 'Bağlı değil, QR okut';
    color = colors.textMuted;
    onPress = onPair;
  } else if (targetKind === 'webcam') {
    if (link.busy) text = 'Başka telefon bağlı';
    else if (link.notFound) text = 'Bilgisayar bulunamadı';
    else if (live) {
      text = `Bilgisayara bağlı · ${link.pcName ?? targetPc}`;
      color = colors.success;
    } else if (link.connected && state === 'idle' && !link.wantLive) {
      // Yayın durduruldu (masaüstünden ya da bildirimden): hap yeniden başlatır. Başlatma beklerken (welcome'dan
      // hemen sonra) gösterilmez.
      text = 'Yayın durdu, başlat';
      color = colors.textMuted;
      onPress = () => void setLive(true);
    } else {
      text = 'Bağlanıyor…';
      blink = true;
    }
  } else {
    const name = targetKind === 'obs' ? `OBS: ${targetLabel}` : host;
    if (live) {
      text = `Yayında · ${name}`;
      color = colors.success;
    } else if (trying) {
      text = 'Bağlanıyor…';
      blink = true;
    } else if (state === 'failed') {
      text = 'Bağlanamadı';
      color = colors.live;
    } else {
      text = name;
      color = colors.textMuted;
    }
  }
  const hot = !!stats && stats.thermal >= 2;
  const lowBattery = !!stats && stats.battery >= 0 && stats.battery <= 20 && !stats.charging;

  return (
    <Pressable onPress={onPress} style={styles.pill} accessibilityRole="button" accessibilityLabel={text}>
      <Led color={color} blink={blink} />
      <Text style={styles.pillText} numberOfLines={1}>
        {text}
      </Text>
      {hot ? <Ionicons name="thermometer" size={15} color={stats!.thermal >= 3 ? colors.live : colors.warning} accessibilityLabel="Telefon ısınıyor" /> : null}
      {lowBattery ? <Ionicons name="battery-dead" size={16} color={colors.warning} accessibilityLabel={`Pil yüzde ${stats!.battery}`} /> : null}
    </Pressable>
  );
}

function Led({ color, blink }: { color: string; blink?: boolean }) {
  const a = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    let loop: Animated.CompositeAnimation | undefined;
    let cancelled = false;
    if (blink) {
      AccessibilityInfo.isReduceMotionEnabled()
        .then((reduce) => {
          if (reduce || cancelled) return;
          loop = Animated.loop(
            Animated.sequence([
              Animated.timing(a, { toValue: 0.25, duration: 600, useNativeDriver: true }),
              Animated.timing(a, { toValue: 1, duration: 600, useNativeDriver: true }),
            ]),
          );
          loop.start();
        })
        .catch(() => {});
    }
    return () => {
      cancelled = true;
      loop?.stop();
      a.setValue(1);
    };
  }, [blink, a]);
  return <Animated.View style={[styles.led, { backgroundColor: color, opacity: a }]} />;
}

/** Açık kameranın yönündeki lensler (ör. 0,5× 1× 3×); o yönde tek lens varsa hiç görünmez. */
function LensChips({ vertical }: { vertical: boolean }) {
  const lenses = useApp((s) => s.lenses);
  const facing = useApp((s) => s.camera?.facing);
  const current = useApp((s) => s.camera?.lens);
  const labels = lensButtonLabels(lenses);
  const items = lenses.map((l, i) => ({ l, label: labels[i] })).filter((x) => x.l.facing === facing);
  if (items.length < 2) return null;
  return (
    <View style={[styles.lenses, vertical && styles.lensesVertical]}>
      {items.map(({ l, label }) => {
        const on = l.id === current;
        return (
          <Pressable
            key={l.id}
            onPress={() => {
              void Haptics.selectionAsync();
              void control.lens(l.id);
            }}
            accessibilityRole="button"
            accessibilityLabel={`Lens ${label}`}
            accessibilityState={{ selected: on }}
            hitSlop={{ top: 4, bottom: 4 }}
            style={({ pressed }) => [styles.lens, on && styles.lensOn, pressed && styles.pressed]}
          >
            <Text style={[styles.lensText, on && { color: colors.background }]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Üç büyük düğme: Çevir, Mikrofon, Karart. Yayın düğmesi yalnız eski OBS/elle hedefte (masaüstüyle yayın kendiliğinden). */
function MainButtons({ vertical, onDim, onPair }: { vertical: boolean; onDim: () => void; onPair: () => void }) {
  const state = useApp((s) => s.state);
  const host = useApp((s) => s.pcHost);
  const targetKind = useApp((s) => s.targetKind);
  const audio = useApp((s) => s.audio);
  const micOk = useApp((s) => s.micOk);
  const active = state === 'live' || state === 'connecting' || state === 'retrying';
  const showRecord = !!host && targetKind !== 'webcam';
  const micOn = audio && micOk;
  // Yatayda sütun Ayarlar düğmesinin altından alt kenara sığmalı (~285 dp): 3 × (46 + etiket) + boşluklar ≈ 220 dp.
  const size = vertical ? 46 : 62;

  const flip = async () => {
    void Haptics.selectionAsync();
    const facing = await CamlinkEngine.switchCamera().catch(() => null);
    // Yön değişince yönün varsayılan lensi açılır; kayıtlı lens seçimi geçersiz olur.
    if (facing) {
      useApp.getState().save({ lens: '' });
      useApp.setState((s) => (s.camera ? { camera: { ...s.camera, facing, torch: false } } : {}));
    }
  };

  const toggleMic = () => {
    void Haptics.selectionAsync();
    if (!micOk) {
      Alert.alert('Mikrofon izni yok', "Ses göndermek için CamLink'e mikrofon izni ver. Sonra uygulamayı yeniden aç.", [
        { text: 'Vazgeç', style: 'cancel' },
        { text: 'Ayarları aç', onPress: () => void Linking.openSettings() },
      ]);
      return;
    }
    void control.mic(!audio);
  };

  const toggleStream = async () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Heavy);
    if (active) await setLive(false);
    else if (!(await setLive(true))) onPair();
  };

  return (
    <View style={vertical ? styles.btnColumn : styles.btnRow}>
      <RoundKey size={size} icon="camera-reverse" label="Çevir" a11y="Ön ya da arka kameraya geç" onPress={() => void flip()} />
      {showRecord ? <RecordButton compact={vertical} active={active} busy={state === 'connecting' || state === 'retrying'} onPress={() => void toggleStream()} /> : null}
      <RoundKey
        size={size}
        icon={micOn ? 'mic' : 'mic-off'}
        label={micOn ? 'Mikrofon' : 'Ses kapalı'}
        off={!micOn}
        a11y={!micOk ? 'Mikrofon izni yok' : micOn ? 'Mikrofon açık, kapatmak için dokun' : 'Mikrofon kapalı, açmak için dokun'}
        onPress={toggleMic}
      />
      <RoundKey size={size} icon="moon" label="Karart" a11y="Ekranı karart" onPress={onDim} />
    </View>
  );
}

/** Görüntünün üstündeki yuvarlak düğme. `off`: kapalı olduğu gözden kaçmasın diye kırmızı (mikrofon). */
function RoundKey({ icon, label, onPress, off, size, a11y }: { icon: string; label: string; onPress: () => void; off?: boolean; size: number; a11y: string }) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11y}
      accessibilityState={off === undefined ? undefined : { selected: !off }}
      hitSlop={4}
      style={({ pressed }) => [styles.roundWrap, pressed && styles.pressed]}
    >
      <View style={[styles.round, { width: size, height: size, borderRadius: size / 2 }, off && { backgroundColor: colors.live }]}>
        <Ionicons name={icon as any} size={Math.round(size * 0.42)} color="#fff" />
      </View>
      <Text style={styles.roundLabel}>{label}</Text>
    </Pressable>
  );
}

/** Kamera uygulamalarındaki kayıt düğmesi (yalnız OBS/elle hedefte): beyaz halka, içi kırmızı; yayındayken durdur karesi. */
function RecordButton({ active, busy, compact, onPress }: { active: boolean; busy: boolean; compact: boolean; onPress: () => void }) {
  const outer = compact ? 50 : 70;
  const inner = active ? outer * 0.4 : outer - 14;
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={active ? 'Yayını durdur' : 'Yayını başlat'}
      style={({ pressed }) => [styles.rec, { width: outer, height: outer, borderRadius: outer / 2 }, pressed && styles.pressed]}
    >
      {busy ? <ActivityIndicator color="#fff" /> : <View style={{ width: inner, height: inner, borderRadius: active ? 6 : inner / 2, backgroundColor: colors.live }} />}
    </Pressable>
  );
}

function DimScreen({ onWake }: { onWake: () => void }) {
  const state = useApp((s) => s.state);
  return (
    <Pressable style={styles.dim} onPress={onWake} accessibilityLabel="Ekranı aç">
      <Led color={state === 'live' ? colors.live : colors.textMuted} blink={state === 'live'} />
      <Text style={styles.dimText}>{state === 'live' ? 'Yayın sürüyor' : 'Ekran karartıldı'}</Text>
      <Text style={styles.dimHint}>Açmak için dokun</Text>
    </Pressable>
  );
}

const shadowText = { textShadowColor: 'rgba(0,0,0,0.85)', textShadowRadius: 4, textShadowOffset: { width: 0, height: 1 } };

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.background },
  center: { alignItems: 'center', justifyContent: 'center' },
  pressed: { opacity: 0.65 },
  gateTitle: { color: colors.text, fontSize: 24, fontFamily: font.semi },
  gateText: { color: colors.textMuted, fontSize: 16, textAlign: 'center', lineHeight: 22, fontFamily: font.body, maxWidth: 360 },
  topBar: { position: 'absolute', top: 0, left: 0, right: 0, flexDirection: 'row', alignItems: 'flex-start', gap: 8 },
  topLeft: { flex: 1, alignItems: 'flex-start', gap: 8 },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    height: 44,
    paddingHorizontal: 16,
    borderRadius: 22,
    backgroundColor: colors.overlay,
    maxWidth: 360,
  },
  pillText: { color: colors.text, fontFamily: font.semi, fontSize: 15, flexShrink: 1 },
  led: { width: 9, height: 9, borderRadius: 5 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    maxWidth: 360,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: radius.lg,
    backgroundColor: 'rgba(16, 17, 20, 0.85)',
  },
  bannerText: { color: colors.text, fontFamily: font.medium, fontSize: 14.5, flexShrink: 1 },
  pairCard: { width: '100%', maxWidth: 360, padding: 24, borderRadius: radius.xl, backgroundColor: colors.panel },
  pairTitle: { color: colors.text, fontFamily: font.semi, fontSize: 28, letterSpacing: -0.4 },
  pairSub: { color: colors.textMuted, fontFamily: font.body, fontSize: 16.5, lineHeight: 23, marginTop: 6 },
  pairBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10, height: 54, marginTop: 22, borderRadius: radius.lg, backgroundColor: colors.primary },
  pairBtnText: { color: '#fff', fontFamily: font.semi, fontSize: 16.5 },
  pairCompact: { flexDirection: 'row', alignItems: 'center', gap: 9, height: 44, paddingHorizontal: 16, borderRadius: 22, backgroundColor: colors.primary },
  shadeBottom: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 260 },
  shadeRight: { position: 'absolute', top: 0, bottom: 0, right: 0, width: 260 },
  bottomStack: { position: 'absolute', left: 0, right: 0, bottom: 0, gap: 20, alignItems: 'center' },
  // Yatayda lens çipleri düğmelerin yanında (üstünde değil): sütun yüksekliği yalnız düğmeler kadar.
  sideColumn: { position: 'absolute', flexDirection: 'row', gap: 10, alignItems: 'center', justifyContent: 'center' },
  btnRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 20 },
  btnColumn: { alignItems: 'center', gap: 8 },
  round: { alignItems: 'center', justifyContent: 'center', backgroundColor: 'rgba(38, 41, 47, 0.78)' },
  roundWrap: { alignItems: 'center', gap: 6, minWidth: 68 },
  roundLabel: { color: '#fff', fontFamily: font.medium, fontSize: 13.5, ...shadowText },
  lenses: { flexDirection: 'row', gap: 2, padding: 4, borderRadius: 24, backgroundColor: colors.overlay },
  lensesVertical: { flexDirection: 'column' },
  lens: { minWidth: 48, height: 40, paddingHorizontal: 10, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  lensOn: { backgroundColor: '#fff' },
  lensText: { color: colors.text, fontFamily: font.semi, fontSize: 15 },
  rec: { alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: '#fff' },
  dim: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: '#000', alignItems: 'center', justifyContent: 'center', gap: 10 },
  dimText: { color: '#6B6F78', fontSize: 17, fontFamily: font.semi },
  dimHint: { color: '#4A4D55', fontSize: 14, fontFamily: font.body },
});
