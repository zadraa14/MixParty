"use client";

import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { QRCodeCanvas } from "qrcode.react";
import { io } from "socket.io-client";
import {
  ArrowBigUp,
  Activity,
  Battery,
  Camera,
  Cast,
  Images,
  Bot,
  BrainCircuit,
  Check,
  Copy,
  Crown,
  DoorClosed,
  Disc3,
  Trash2,
  Expand,
  Headphones,
  Heart,
  Gauge,
  ListMusic,
  MessageCircle,
  Mic2,
  Music4,
  Pause,
  Play,
  Plus,
  QrCode,
  Radio,
  RefreshCw,
  Route,
  Sparkles,
  Search,
  Share2,
  Shuffle,
  SkipBack,
  SkipForward,
  TrendingUp,
  Trophy,
  UserPlus,
  UserRound,
  Zap,
  UsersRound,
  WandSparkles,
  Wifi,
  WifiOff,
  X,
} from "lucide-react";
import { getApiBaseUrl, getSocketPath, getSocketUrl } from "../../../lib/config";
import MixPartyBackground from "../../../components/MixPartyBackground";

declare global {
  interface Window {
    YT: any;
    onYouTubeIframeAPIReady: any;
    __onGCastApiAvailable?: (isAvailable: boolean) => void;
  }
}

type YoutubeSuggestion = {
  id: string;
  title: string;
  thumbnail: string;
  channelTitle?: string;
  durationSeconds?: number;
  artistName?: string;
  featuredArtistNames?: string[];
  albumName?: string;
  metadataSource?: "ART_TRACK_DESCRIPTION" | "TITLE_CHANNEL" | "QUERY_FALLBACK";
  metadataConfidence?: number;
  coverStatus?: "pending" | "found" | "not_found" | "error";
  coverUrl?: string;
  coverSource?: "APPLE_ITUNES" | "MUSICBRAINZ_CAA" | "APPLE_ARTIST_FALLBACK";
  coverWidth?: number;
  coverHeight?: number;
  coverLastCheckedAt?: number;
  sourceQuery?: string;
  suggestionPool?: YoutubeSuggestion[];
};

type Song = {
  title: string;
  videoId: string;
  thumbnail: string;
  durationSeconds?: number;
  votes: number;
  addedBy: string;
  voters: string[];
  played: boolean;
  addedAt: number;
  sourceQuery?: string;
  suggestionPool?: YoutubeSuggestion[];
  artistName?: string;
  featuredArtistNames?: string[];
  albumName?: string;
  metadataSource?: "ART_TRACK_DESCRIPTION" | "TITLE_CHANNEL" | "QUERY_FALLBACK";
  metadataConfidence?: number;
  coverStatus?: "pending" | "found" | "not_found" | "error";
  coverUrl?: string;
  coverSource?: "APPLE_ITUNES" | "MUSICBRAINZ_CAA" | "APPLE_ARTIST_FALLBACK";
  coverWidth?: number;
  coverHeight?: number;
  coverLastCheckedAt?: number;
  addedById?: string;
  voterIds?: string[];
};

type Participant = { id: string; name: string; avatar?: string; accountId?: string };
type ParticipantProfile = { id: string; name: string; avatar?: string; accountId?: string };

type DjInteraction = {
  id: string;
  kind: "join" | "vote" | "add";
  name: string;
  avatar?: string;
  detail: string;
  at: number;
};

type FloatingPlayerPosition = {
  x: number;
  y: number;
};

const MIXPARTY_DEFAULT_COVER = "/branding/icon.png";

// Sépare "Artiste - Titre" quand YouTube ne fournit pas l'artiste,
// pour éviter le texte générique "Artiste MixParty".
function songLabel(song: { title?: string; artistName?: string } | null | undefined) {
  const title = String(song?.title || "").trim();
  const artist = String(song?.artistName || "").trim();
  if (artist) return { title, artist };
  const match = title.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (match) return { artist: match[1].trim(), title: match[2].trim() };
  return { title, artist: "Artiste inconnu" };
}

const MIXPARTY_CAST_APP_ID = "111703F0";
const MIXPARTY_CAST_NAMESPACE = "urn:x-cast:fr.mixparty.display";

const MIXPARTY_ACCOUNT_TOKEN_KEY = "mixparty.account.token.v1";
const MIXPARTY_MOBILE_FLOATING_PLAYER_POSITION_KEY =
  "mixparty.mobile.djFloatingPlayer.position.v1";

function mixPartyAccountAuthHeader(): Record<string, string> {
  if (typeof window === "undefined") return {};
  const token = localStorage.getItem(MIXPARTY_ACCOUNT_TOKEN_KEY) || "";
  return token ? { Authorization: `Bearer ${token}` } : {};
}


// Karaoké is paused. All implementation stays in this file for future reactivation.
const KARAOKE_ENABLED = false;

function hasHdCover(song?: Song | null): boolean {
  return Boolean(song?.coverStatus === "found" && song.coverUrl);
}

function getSongArtwork(song?: Song | null): string {
  return hasHdCover(song) ? song!.coverUrl! : MIXPARTY_DEFAULT_COVER;
}

const DEFAULT_AVATARS = [
  "/avatars/default/001-panda.png",
  "/avatars/default/002-corgi.png",
  "/avatars/default/003-black-cat.png",
  "/avatars/default/004-shiba.png",
  "/avatars/default/005-sloth.png",
  "/avatars/default/006-rabbit.png",
  "/avatars/default/007-tiger.png",
  "/avatars/default/008-lion.png",
  "/avatars/default/009-fox.png",
  "/avatars/default/010-wolf.png",
  "/avatars/default/011-koala.png",
  "/avatars/default/012-bear.png",
  "/avatars/default/013-raccoon.png",
  "/avatars/default/014-giraffe.png",
  "/avatars/default/015-monkey.png",
  "/avatars/default/016-bull.png",
  "/avatars/default/017-duck.png",
  "/avatars/default/018-owl.png",
  "/avatars/default/019-frog.png",
  "/avatars/default/020-penguin.png",
] as const;

function defaultAvatarForParticipant(participantId: string) {
  let hash = 0;
  for (let index = 0; index < participantId.length; index += 1) {
    hash = (hash * 31 + participantId.charCodeAt(index)) >>> 0;
  }
  return DEFAULT_AVATARS[hash % DEFAULT_AVATARS.length];
}


type KaraokeCatalogSong = {
  videoId: string;
  title: string;
  rawTitle?: string;
  artistName: string;
  thumbnail?: string;
  durationSeconds?: number;
  lrclibId?: number | null;
  matchedTrackName?: string;
  matchedArtistName?: string;
  matchedAlbumName?: string;
};

type KaraokeCatalogResponse = {
  totalReady: number;
  matched: number;
  returned: number;
  offset?: number;
  limit?: number;
  hasMore?: boolean;
  nextOffset?: number | null;
  query: string;
  items: KaraokeCatalogSong[];
};

type Party = {
  code: string;
  currentSong: Song | null;
  songs: Song[];
  history: Song[];
  participants: Participant[];
  participantProfiles?: ParticipantProfile[];
  partyBrainAutoRelayEnabled?: boolean;
  showYoutubeClip?: boolean;
};

function normalizeParty(data: Partial<Party> | null | undefined): Party | null {
  if (!data?.code) return null;

  return {
    code: data.code,
    currentSong: data.currentSong ?? null,
    songs: Array.isArray(data.songs) ? data.songs : [],
    history: Array.isArray(data.history) ? data.history : [],
    participants: Array.isArray(data.participants) ? data.participants : [],
    participantProfiles: Array.isArray(data.participantProfiles)
      ? data.participantProfiles
      : Array.isArray(data.participants)
        ? data.participants.map(({ id, name, avatar, accountId }) => ({
            id,
            name,
            avatar,
            accountId,
          }))
        : [],
    partyBrainAutoRelayEnabled: Boolean(data.partyBrainAutoRelayEnabled),
    showYoutubeClip: Boolean(data.showYoutubeClip),
  };
}

function rotateSuggestions<T extends { id: string }>(items: T[], seed: string): T[] {
  if (items.length <= 1) return items;

  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }

  const offset = hash % items.length;
  return [...items.slice(offset), ...items.slice(0, offset)];
}


const PARTY_STYLE_RULES = [
  { name: "Rap FR", keywords: ["gazo", "sdm", "tiakola", "ninho", "naps", "jul", "booba", "koba", "damso", "rap", "drill", "hip hop"] },
  { name: "Afro / Amapiano", keywords: ["afro", "amapiano", "aya", "burna", "wizkid", "tems", "davido", "dadju", "tayc"] },
  { name: "Électro / Dance", keywords: ["house", "techno", "electro", "dance", "dj", "remix", "guetta", "avicii", "calvin harris"] },
  { name: "Pop festive", keywords: ["pop", "weeknd", "dua lipa", "bruno mars", "rihanna", "beyonce", "katy perry"] },
  { name: "Reggaeton / Latino", keywords: ["reggaeton", "bad bunny", "j balvin", "karol g", "daddy yankee", "latino"] },
  { name: "Rock", keywords: ["rock", "metal", "guitar", "nirvana", "queen", "acdc", "linkin park"] },
] as const;

function detectPartyStyle(value: string) {
  const normalized = value.toLowerCase();
  let best = { name: "Pop festive", score: 0 };
  for (const style of PARTY_STYLE_RULES) {
    const score = style.keywords.reduce((total, keyword) => total + (normalized.includes(keyword) ? 1 : 0), 0);
    if (score > best.score) best = { name: style.name, score };
  }
  return best;
}

function transitionScore(from: string, to: string) {
  if (from === to) return 96;
  const compatible = new Set([
    "Rap FR|Afro / Amapiano", "Afro / Amapiano|Rap FR",
    "Afro / Amapiano|Reggaeton / Latino", "Reggaeton / Latino|Afro / Amapiano",
    "Pop festive|Électro / Dance", "Électro / Dance|Pop festive",
    "Rap FR|Pop festive", "Pop festive|Rap FR",
    "Électro / Dance|Reggaeton / Latino", "Reggaeton / Latino|Électro / Dance",
  ]);
  return compatible.has(`${from}|${to}`) ? 84 : 62;
}

export default function PartyPage() {
  const params = useParams();
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = params.code as string;
  const externalDisplayMode = searchParams.get("display");

  const [party, setParty] = useState<Party | null>(null);
  const [loadError, setLoadError] = useState("");

  const [name, setName] = useState("");
  const [playerName, setPlayerName] = useState("");
  const [participantId, setParticipantId] = useState("");
  const [participantAvatar, setParticipantAvatar] = useState("");
  const [uploadingAvatar, setUploadingAvatar] = useState(false);
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);

  const [search, setSearch] = useState("");
  const [results, setResults] = useState<any[]>([]);
  const [artistSuggestions, setArtistSuggestions] = useState<Array<{
    id: string;
    name: string;
    imageUrl?: string;
    source: "MUSICBRAIN" | "MUSICBRAINZ";
    songCount?: number;
    score?: number;
    country?: string;
  }>>([]);
  const [artistSuggestionsLoading, setArtistSuggestionsLoading] = useState(false);
  const [activeSearchCategory, setActiveSearchCategory] = useState<string | null>(null);
  const [shareUrl, setShareUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const [mobileQrOpen, setMobileQrOpen] = useState(false);
  const [searching, setSearching] = useState(false);
  const [mobileSearchError, setMobileSearchError] = useState("");
  const [recentlyAddedVideoId, setRecentlyAddedVideoId] = useState<string | null>(null);
  const [karaokeMode, setKaraokeMode] = useState(false);
  const [karaokeScreenOpen, setKaraokeScreenOpen] = useState(false);
  const [karaokeCatalog, setKaraokeCatalog] = useState<KaraokeCatalogResponse | null>(null);
  const [karaokeCatalogSearch, setKaraokeCatalogSearch] = useState("");
  const [karaokeCatalogLoading, setKaraokeCatalogLoading] = useState(false);
  const [karaokeCatalogError, setKaraokeCatalogError] = useState("");
  const [karaokeLetterFilter, setKaraokeLetterFilter] = useState("ALL");
  const [karaokeOpenArtists, setKaraokeOpenArtists] = useState<Set<string>>(new Set());
  const [karaokeLoadedOffset, setKaraokeLoadedOffset] = useState(0);
  const [karaokeHasMore, setKaraokeHasMore] = useState(false);
  const [karaokeLoadingMore, setKaraokeLoadingMore] = useState(false);
  const [karaokeDebouncedSearch, setKaraokeDebouncedSearch] = useState("");
  const [karaokeUserInteracting, setKaraokeUserInteracting] = useState(false);
  const [searchInsight, setSearchInsight] = useState<null | {
    sampleSize: number;
    message: string;
    hourMessage?: string;
    nextArtists: Array<{ artistName: string; count: number; confidence: number }>;
  }>(null);
  const [joining, setJoining] = useState(false);
  const [addingVideoId, setAddingVideoId] = useState<string | null>(null);
  const [suggestions, setSuggestions] = useState<any[]>([]);
  const [loadingSuggestions, setLoadingSuggestions] = useState(false);
  const [voteBurst, setVoteBurst] = useState<string | null>(null);
  const [activeMobileTab, setActiveMobileTab] = useState<
    "playback" | "add" | "karaoke" | "queue" | "ranking" | "guests" | "profile"
  >("playback");
  const [queueMobileView, setQueueMobileView] = useState<"all" | "votes" | "recent">("all");
  const [isPlaybackController, setIsPlaybackController] = useState(false);
  const [remotePlayback, setRemotePlayback] = useState({ state: 2, time: 0, receivedAt: Date.now() });
  const [youtubeError, setYoutubeError] = useState<number | null>(null);
  const [djModeActive, setDjModeActive] = useState(false);
  const [mobileDjPanelOpen, setMobileDjPanelOpen] = useState(false);
  const [profileOverlayOpen, setProfileOverlayOpen] = useState(false);
  const [queueActionNotice, setQueueActionNotice] = useState("");
  const [pendingMobileRemoval, setPendingMobileRemoval] = useState<{ index: number; song: Song } | null>(null);
  const [removingQueuedSong, setRemovingQueuedSong] = useState(false);
  const [isPartyCreator, setIsPartyCreator] = useState(false);
  const [endPartyConfirmOpen, setEndPartyConfirmOpen] = useState(false);
  const [endingParty, setEndingParty] = useState(false);
  const [partyBrainRelayUpdating, setPartyBrainRelayUpdating] = useState(false);
  const [clipDisplayUpdating, setClipDisplayUpdating] = useState(false);
  const [djModeStartedAt, setDjModeStartedAt] = useState<number | null>(null);
  const [djModeElapsed, setDjModeElapsed] = useState(0);
  const [tvModeActive, setTvModeActive] = useState(false);
  const [castSdkReady, setCastSdkReady] = useState(false);
  const [castAvailable, setCastAvailable] = useState(false);
  const [castConnected, setCastConnected] = useState(false);
  const [castConnecting, setCastConnecting] = useState(false);
  const [castStateLabel, setCastStateLabel] = useState("INITIALISATION");
  const [castReceiverStatus, setCastReceiverStatus] = useState("Ping non envoyé");
  const [castSessionDebug, setCastSessionDebug] = useState("Session non ouverte");
  const [castDeviceName, setCastDeviceName] = useState("");
  const [castDisplayMode, setCastDisplayMode] = useState<"tv" | "karaoke">("tv");
  const [tvPlayback, setTvPlayback] = useState({ time: 0, duration: 0, state: 2 });
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [networkOnline, setNetworkOnline] = useState(true);
  const [batteryLevel, setBatteryLevel] = useState<number | null>(null);
  const [resumeRequired, setResumeRequired] = useState(false);
  const [playerHostElement, setPlayerHostElement] = useState<HTMLDivElement | null>(null);
  const [floatingPlayerPosition, setFloatingPlayerPosition] =
    useState<FloatingPlayerPosition | null>(null);
  const [playerAudit, setPlayerAudit] = useState<Array<{ at: number; event: string; detail?: string }>>([]);
  const [djInteractions, setDjInteractions] = useState<DjInteraction[]>([]);
  const interactionSnapshotRef = useRef({ participants: new Set<string>(), songs: new Set<string>(), voters: new Set<string>() });
  const DEBUG_PLAYER = false;
  const wakeLockRef = useRef<any>(null);
  const playerRef = useRef<any>(null);
  const playerReadyRef = useRef(false);
  const loadedVideoIdRef = useRef("");
  const pendingVideoIdRef = useRef("");
  const currentVideoIdRef = useRef("");
  const djModeActiveRef = useRef(false);
  const socketRef = useRef<any>(null);
  const isPlaybackControllerRef = useRef(false);
  const applyingRemotePlaybackRef = useRef(false);
  const changingSongRef = useRef(false);
  const karaokeBackgroundLoadTimerRef = useRef<number | null>(null);
  const castContextRef = useRef<any>(null);
  const castDisplayModeRef = useRef<"tv" | "karaoke">("tv");
  const castPlaybackRef = useRef({ time: 0, duration: 0, state: 2, videoId: "" });
  const mobileFloatingPlayerRef = useRef<HTMLElement | null>(null);
  const floatingPlayerPositionRef = useRef<FloatingPlayerPosition | null>(null);
  const floatingPlayerDragRef = useRef<{
    pointerId: number;
    offsetX: number;
    offsetY: number;
  } | null>(null);

  const mobileFloatingPlayerActive = Boolean(
    activeMobileTab !== "playback" &&
      isPlaybackController &&
      party?.currentSong,
  );

  const mobileFloatingPlayerStyle =
    mobileFloatingPlayerActive && floatingPlayerPosition
      ? ({
          "--mixparty-floating-left": `${floatingPlayerPosition.x}px`,
          "--mixparty-floating-top": `${floatingPlayerPosition.y}px`,
        } as CSSProperties)
      : undefined;

  function clampMobileFloatingPlayerPosition(
    x: number,
    y: number,
  ): FloatingPlayerPosition {
    if (typeof window === "undefined") return { x, y };

    const element = mobileFloatingPlayerRef.current;
    const width = element?.offsetWidth || (window.innerWidth <= 359 ? 200 : 220);
    const height = element?.offsetHeight || 200;
    const viewportWidth = window.visualViewport?.width || window.innerWidth;
    const viewportHeight = window.visualViewport?.height || window.innerHeight;

    // La poignée reste toujours visible en haut et la navigation mobile
    // reste accessible en bas : impossible de perdre le player hors écran.
    const sideMargin = 8;
    const topMargin = 38;
    const bottomReserved = 82;
    const maxX = Math.max(sideMargin, viewportWidth - width - sideMargin);
    const maxY = Math.max(topMargin, viewportHeight - height - bottomReserved);

    return {
      x: Math.min(Math.max(x, sideMargin), maxX),
      y: Math.min(Math.max(y, topMargin), maxY),
    };
  }

  function applyMobileFloatingPlayerPosition(position: FloatingPlayerPosition) {
    floatingPlayerPositionRef.current = position;
    setFloatingPlayerPosition(position);
  }

  function saveMobileFloatingPlayerPosition(position: FloatingPlayerPosition | null) {
    if (!position || typeof window === "undefined") return;
    try {
      localStorage.setItem(
        MIXPARTY_MOBILE_FLOATING_PLAYER_POSITION_KEY,
        JSON.stringify(position),
      );
    } catch {
      // La position reste conservée en mémoire même si le stockage local est indisponible.
    }
  }

  function startMobileFloatingPlayerDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    if (!mobileFloatingPlayerActive) return;

    const element = mobileFloatingPlayerRef.current;
    if (!element) return;

    event.preventDefault();
    event.stopPropagation();

    const rect = element.getBoundingClientRect();
    const current = clampMobileFloatingPlayerPosition(rect.left, rect.top);
    applyMobileFloatingPlayerPosition(current);

    floatingPlayerDragRef.current = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top,
    };

    try {
      event.currentTarget.setPointerCapture(event.pointerId);
    } catch {
      // Pointer capture non disponible : les événements standards continuent de fonctionner.
    }
  }

  function moveMobileFloatingPlayer(
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    const drag = floatingPlayerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    event.preventDefault();
    const next = clampMobileFloatingPlayerPosition(
      event.clientX - drag.offsetX,
      event.clientY - drag.offsetY,
    );
    applyMobileFloatingPlayerPosition(next);
  }

  function stopMobileFloatingPlayerDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
  ) {
    const drag = floatingPlayerDragRef.current;
    if (!drag || drag.pointerId !== event.pointerId) return;

    event.preventDefault();
    floatingPlayerDragRef.current = null;
    saveMobileFloatingPlayerPosition(floatingPlayerPositionRef.current);

    try {
      event.currentTarget.releasePointerCapture(event.pointerId);
    } catch {
      // Rien à libérer sur les navigateurs qui n'exposent pas pointer capture.
    }
  }

  function addPlayerAudit(event: string, detail?: string) {
    const entry = { at: Date.now(), event, detail };
    console.log(`[PlayerAudit] ${event}${detail ? ` — ${detail}` : ""}`);
    setPlayerAudit((previous) => [...previous.slice(-39), entry]);
  }

  function forceYoutubeVolume(player: any) {
    if (!player) return;

    try {
      player.unMute?.();
      player.setVolume?.(100);
      addPlayerAudit("VOLUME_100", "lecteur YouTube rétabli à 100 %");
    } catch (error) {
      console.warn("Impossible de remettre le volume YouTube à 100 %", error);
    }
  }

  useEffect(() => {
    const userAgent = navigator.userAgent || "";
    const androidWebView =
      /;\s*wv\)/i.test(userAgent) ||
      /\bVersion\/\d+(?:\.\d+)*\s+Chrome\/.*Mobile\s+Safari/i.test(userAgent);

    const knownInAppBrowser =
      /Snapchat|Instagram|FBAN|FBAV|FB_IAB|Line\//i.test(userAgent);

    setIsInAppBrowser(androidWebView || knownInAppBrowser);
  }, []);

  useEffect(() => {
    const saved = localStorage.getItem("playerName");
    const resolvedName = saved || "";

    let stableId = localStorage.getItem("mixparty.participant.id") || "";
    if (!stableId) {
      stableId = globalThis.crypto?.randomUUID?.() || `participant-${Date.now()}-${Math.random().toString(36).slice(2)}`;
      localStorage.setItem("mixparty.participant.id", stableId);
    }

    const personalPhoto = localStorage.getItem("mixparty.profile.photo.v1") || "";
    const avatar = personalPhoto || defaultAvatarForParticipant(stableId);

    setParticipantId(stableId);
    setParticipantAvatar(avatar);

    if (resolvedName) {
      setPlayerName(resolvedName);
      setName(resolvedName);
    }
  }, []);

  useEffect(() => {
    if (!code) return;

    setShareUrl(`${window.location.origin}/party/${code}`);
  }, [code]);

  useEffect(() => {
    if (!code) return;
    setIsPartyCreator(
      Boolean(localStorage.getItem(`mixparty_creator_${code}`)),
    );
  }, [code]);

  useEffect(() => {
    djModeActiveRef.current = djModeActive;
  }, [djModeActive]);

  useEffect(() => {
    if (!queueActionNotice) return;
    const timer = window.setTimeout(() => setQueueActionNotice(""), 2600);
    return () => window.clearTimeout(timer);
  }, [queueActionNotice]);

  function isMobileViewport() {
    return typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
  }

  function showQueueActionMessage(message: string) {
    if (isMobileViewport()) {
      setQueueActionNotice(message);
      return;
    }
    window.alert(message);
  }

  useEffect(() => {
    if (!mobileFloatingPlayerActive || typeof window === "undefined") return;

    const frame = window.requestAnimationFrame(() => {
      let restored = floatingPlayerPositionRef.current;

      if (!restored) {
        try {
          const raw = localStorage.getItem(
            MIXPARTY_MOBILE_FLOATING_PLAYER_POSITION_KEY,
          );
          const parsed = raw ? JSON.parse(raw) : null;
          if (
            parsed &&
            Number.isFinite(Number(parsed.x)) &&
            Number.isFinite(Number(parsed.y))
          ) {
            restored = { x: Number(parsed.x), y: Number(parsed.y) };
          }
        } catch {
          restored = null;
        }
      }

      if (!restored) {
        const rect = mobileFloatingPlayerRef.current?.getBoundingClientRect();
        if (rect) restored = { x: rect.left, y: rect.top };
      }

      if (restored) {
        applyMobileFloatingPlayerPosition(
          clampMobileFloatingPlayerPosition(restored.x, restored.y),
        );
      }
    });

    const keepPlayerInsideViewport = () => {
      const current = floatingPlayerPositionRef.current;
      if (!current) return;
      const next = clampMobileFloatingPlayerPosition(current.x, current.y);
      applyMobileFloatingPlayerPosition(next);
      saveMobileFloatingPlayerPosition(next);
    };

    window.addEventListener("resize", keepPlayerInsideViewport);
    window.visualViewport?.addEventListener("resize", keepPlayerInsideViewport);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", keepPlayerInsideViewport);
      window.visualViewport?.removeEventListener("resize", keepPlayerInsideViewport);
      floatingPlayerDragRef.current = null;
    };
  }, [mobileFloatingPlayerActive]);

  // Écran externe / Google Cast :
  // quand la page est ouverte avec ?display=tv, on réutilise exactement
  // le Mode TV existant sans créer un second design.
  useEffect(() => {
    if (externalDisplayMode !== "tv") return;

    setTvModeActive(true);

    return () => {
      setTvModeActive(false);
    };
  }, [externalDisplayMode]);

  useEffect(() => {
    castDisplayModeRef.current = castDisplayMode;
  }, [castDisplayMode]);

  useEffect(() => {
    castPlaybackRef.current = {
      time: Number(tvPlayback.time || 0),
      duration: Number(tvPlayback.duration || party?.currentSong?.durationSeconds || 0),
      state: Number(tvPlayback.state ?? 2),
      videoId: String(party?.currentSong?.videoId || ""),
    };
  }, [
    tvPlayback.time,
    tvPlayback.duration,
    tvPlayback.state,
    party?.currentSong?.videoId,
    party?.currentSong?.durationSeconds,
  ]);

  // Pendant une session Cast, le téléphone/PC DJ reste le lecteur principal.
  // Il envoie seulement la position de lecture au Receiver autonome afin
  // d'afficher une timeline TV et des paroles Karaoké parfaitement synchronisées.
  useEffect(() => {
    if (!castConnected) return;

    const sendPlaybackToCast = () => {
      const context =
        castContextRef.current ||
        (window as any).cast?.framework?.CastContext?.getInstance?.();
      const session = context?.getCurrentSession?.();
      if (!session) return;

      const playback = castPlaybackRef.current;

      session
        .sendMessage(MIXPARTY_CAST_NAMESPACE, {
          type: "mixparty_playback",
          partyCode: code,
          mode: castDisplayModeRef.current,
          videoId: playback.videoId,
          time: playback.time,
          duration: playback.duration,
          state: playback.state,
          sentAt: Date.now(),
        })
        .catch(() => {});
    };

    sendPlaybackToCast();
    const timer = window.setInterval(sendPlaybackToCast, 750);
    return () => window.clearInterval(timer);
  }, [castConnected, code]);

  useEffect(() => {
    let cancelled = false;
    let context: any = null;
    let castStateHandler: ((event: any) => void) | null = null;
    let sessionStateHandler: ((event: any) => void) | null = null;

    function sendInitialDisplayToSession(session: any) {
      if (!session) return;

      const payload = {
        type: "mixparty_display",
        version: "cast-v2",
        partyCode: code,
        mode: castDisplayModeRef.current,
      };

      session
        .sendMessage(MIXPARTY_CAST_NAMESPACE, payload)
        .catch((error: unknown) => {
          console.warn("Message Cast initial non envoyé", error);
        });
    }

    function initializeCastApi() {
      if (cancelled) return;

      const framework = (window as any).cast?.framework;
      const chromeCast = (window as any).chrome?.cast;

      if (!framework?.CastContext || !chromeCast?.AutoJoinPolicy) return;

      try {
        context = framework.CastContext.getInstance();
        castContextRef.current = context;

        context.setOptions({
          receiverApplicationId: MIXPARTY_CAST_APP_ID,
          autoJoinPolicy: chromeCast.AutoJoinPolicy.ORIGIN_SCOPED,
        });

        castStateHandler = (event: any) => {
          const state = event?.castState;
          setCastStateLabel(String(state || "UNKNOWN"));
          setCastAvailable(
            state === framework.CastState.NOT_CONNECTED ||
              state === framework.CastState.CONNECTING ||
              state === framework.CastState.CONNECTED
          );
          setCastConnected(state === framework.CastState.CONNECTED);
          console.log("📺 Google Cast state:", state);
        };

        sessionStateHandler = (event: any) => {
          const sessionState = event?.sessionState;

          if (
            sessionState === framework.SessionState.SESSION_STARTED ||
            sessionState === framework.SessionState.SESSION_RESUMED
          ) {
            const session = context.getCurrentSession?.();
            const device = session?.getCastDevice?.();

            setCastConnected(true);
            setCastConnecting(false);
            setCastDeviceName(String(device?.friendlyName || "TV"));
            setCastReceiverStatus("Session ouverte");

            try {
              session.addMessageListener?.(
                MIXPARTY_CAST_NAMESPACE,
                (_namespace: string, message: string) => {
                  try {
                    const payload = JSON.parse(message || "{}");
                    if (payload?.type === "mixparty_party_code_ack") {
                      setCastReceiverStatus(`Code ${payload.partyCode || code} reçu ✅`);
                      console.log("📺 ACK code soirée Receiver MixParty", payload);
                    }
                  } catch {
                    console.log("📺 Message Receiver MixParty", message);
                  }
                }
              );
            } catch (error) {
              console.warn("Listener ACK Receiver indisponible", error);
            }

            sendInitialDisplayToSession(session);

            // Certains Chromecast / Android TV mettent plus d'une seconde
            // à charger le Receiver Next.js. On renvoie donc l'état plusieurs fois.
            [700, 1600, 3000, 5000].forEach((delay) => {
              window.setTimeout(() => {
                sendInitialDisplayToSession(context?.getCurrentSession?.());
              }, delay);
            });
          }

          if (
            sessionState === framework.SessionState.SESSION_ENDING ||
            sessionState === framework.SessionState.SESSION_ENDED
          ) {
            setCastConnected(false);
            setCastConnecting(false);
            setCastDeviceName("");
          }
        };

        context.addEventListener(
          framework.CastContextEventType.CAST_STATE_CHANGED,
          castStateHandler
        );
        context.addEventListener(
          framework.CastContextEventType.SESSION_STATE_CHANGED,
          sessionStateHandler
        );

        const currentState = context.getCastState?.();
        setCastStateLabel(String(currentState || "UNKNOWN"));
        setCastAvailable(
          currentState === framework.CastState.NOT_CONNECTED ||
            currentState === framework.CastState.CONNECTING ||
            currentState === framework.CastState.CONNECTED
        );
        console.log("📺 Google Cast initial state:", currentState);

        const currentSession = context.getCurrentSession?.();
        if (currentSession) {
          const device = currentSession.getCastDevice?.();
          setCastConnected(true);
          setCastDeviceName(String(device?.friendlyName || "TV"));
        }

        setCastSdkReady(true);
      } catch (error) {
        console.error("Initialisation Google Cast impossible", error);
        setCastSdkReady(false);
      }
    }

    const previousCallback = window.__onGCastApiAvailable;
    window.__onGCastApiAvailable = (isAvailable: boolean) => {
      if (typeof previousCallback === "function") previousCallback(isAvailable);
      if (isAvailable) initializeCastApi();
    };

    if ((window as any).cast?.framework?.CastContext) {
      initializeCastApi();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>(
        'script[src*="cast_sender.js"]'
      );

      if (!existingScript) {
        const script = document.createElement("script");
        script.src =
          "https://www.gstatic.com/cv/js/sender/v1/cast_sender.js?loadCastFramework=1";
        script.async = true;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;

      const framework = (window as any).cast?.framework;
      if (context && framework && castStateHandler) {
        context.removeEventListener?.(
          framework.CastContextEventType.CAST_STATE_CHANGED,
          castStateHandler
        );
      }
      if (context && framework && sessionStateHandler) {
        context.removeEventListener?.(
          framework.CastContextEventType.SESSION_STATE_CHANGED,
          sessionStateHandler
        );
      }

      castContextRef.current = null;
    };
  }, [code]);

  async function sendCastDisplayMode(mode: "tv" | "karaoke") {
    const safeMode: "tv" | "karaoke" = KARAOKE_ENABLED ? mode : "tv";
    setCastDisplayMode(safeMode);
    castDisplayModeRef.current = safeMode;

    const context =
      castContextRef.current ||
      (window as any).cast?.framework?.CastContext?.getInstance?.();
    const session = context?.getCurrentSession?.();

    if (!session) return false;

    try {
      await session.sendMessage(MIXPARTY_CAST_NAMESPACE, {
        type: "mixparty_display",
        version: "cast-v2",
        partyCode: code,
        mode: safeMode,
      });
      return true;
    } catch (error) {
      console.error("Impossible de changer l’écran Cast", error);
      return false;
    }
  }

  function describeCastSession(session: any) {
    try {
      const state = String(session?.getSessionState?.() || "UNKNOWN");
      const sessionId = String(session?.getSessionId?.() || "—");
      const metadata = session?.getApplicationMetadata?.();
      const appId = String(metadata?.applicationId || "—");
      const namespaces = Array.isArray(metadata?.namespaces)
        ? metadata.namespaces.map((item: any) => String(item?.name || item || "")).filter(Boolean)
        : [];
      const legacy = session?.getSessionObj?.();
      const legacyStatus = String(legacy?.status || "—");

      const summary =
        `state=${state} | app=${appId} | session=${sessionId.slice(0, 8)} | ` +
        `legacy=${legacyStatus} | namespaces=${namespaces.join(",") || "aucun"}`;

      setCastSessionDebug(summary);
      console.log("📺 Cast session diagnostic", {
        state,
        sessionId,
        appId,
        namespaces,
        legacyStatus,
        metadata,
        legacy,
      });

      return { namespaces, legacy };
    } catch (error) {
      console.warn("Diagnostic session Cast impossible", error);
      setCastSessionDebug("Diagnostic session impossible");
      return { namespaces: [], legacy: null };
    }
  }

  async function sendPartyCodeToCast(session: any) {
    const payload = {
      type: "mixparty_party_code",
      partyCode: code,
      sentAt: Date.now(),
    };

    describeCastSession(session);

    try {
      await session.sendMessage(MIXPARTY_CAST_NAMESPACE, payload);
      setCastReceiverStatus(`Code ${code} envoyé`);
      console.log("📺 Code soirée envoyé au Receiver", payload);
    } catch (error: any) {
      console.warn("📺 Envoi code soirée erreur", error);
      setCastReceiverStatus(
        `Code en erreur: ${String(error?.code || error?.description || error)}`
      );
    }
  }

  async function startMixPartyCast(mode: "tv" | "karaoke" = "tv") {
    const safeMode: "tv" | "karaoke" = KARAOKE_ENABLED ? mode : "tv";
    const framework = (window as any).cast?.framework;
    const context =
      castContextRef.current || framework?.CastContext?.getInstance?.();

    if (!castSdkReady || !context) {
      window.alert(
        "Google Cast n’est pas disponible dans ce navigateur. Utilise Chrome sur Android ou un navigateur compatible Cast."
      );
      return;
    }

    setCastConnecting(true);
    setCastDisplayMode(safeMode);
    castDisplayModeRef.current = safeMode;

    try {
      if (!context.getCurrentSession?.()) {
        await context.requestSession();
      }

      const session = context.getCurrentSession?.();
      if (!session) throw new Error("Aucune session Cast active");

      const device = session.getCastDevice?.();
      setCastDeviceName(String(device?.friendlyName || "TV"));
      setCastConnected(true);

      // Le Receiver vient d’être lancé : on lui transmet la soirée et
      // l’affichage demandé. Un second envoi sécurise les appareils plus lents.
      await sendPartyCodeToCast(session);
      [700, 1600, 3000, 5000].forEach((delay) => {
        window.setTimeout(() => {
          const activeSession =
            castContextRef.current?.getCurrentSession?.() ||
            (window as any).cast?.framework?.CastContext?.getInstance?.()?.getCurrentSession?.();
          if (activeSession) void sendPartyCodeToCast(activeSession);
        }, delay);
      });
    } catch (error: any) {
      // Le clic reste autorisé même si CastState indique NO_DEVICES_AVAILABLE :
      // requestSession donne alors l'erreur réelle du SDK au lieu de masquer le diagnostic.
      const codeValue = String(error?.code || error?.message || error || "UNKNOWN");
      console.warn("Connexion Google Cast annulée ou impossible", error);
      if (!/cancel/i.test(codeValue)) {
        window.alert(`Google Cast : ${codeValue}`);
      }
    } finally {
      setCastConnecting(false);
    }
  }

  async function stopMixPartyCast() {
    const context =
      castContextRef.current ||
      (window as any).cast?.framework?.CastContext?.getInstance?.();
    const session = context?.getCurrentSession?.();

    if (!session) {
      setCastConnected(false);
      setCastDeviceName("");
      return;
    }

    try {
      await session.endSession(true);
    } catch (error) {
      console.warn("Impossible d’arrêter la session Cast", error);
    } finally {
      setCastConnected(false);
      setCastDeviceName("");
    }
  }

  useEffect(() => {
    if (!code || !playerName || !participantId) return;

    const isCreator = Boolean(localStorage.getItem(`mixparty_creator_${code}`));
    localStorage.setItem(
      "mixparty.lastParty.v1",
      JSON.stringify({ code, role: isCreator ? "dj" : "guest", name: playerName, savedAt: Date.now() })
    );

    let cancelled = false;

    async function sendPresence() {
      try {
        const response = await fetch(`${getApiBaseUrl()}/party/${code}/presence`, {
          method: "POST",
          headers: { "Content-Type": "application/json", ...mixPartyAccountAuthHeader() },
          body: JSON.stringify({
            id: participantId,
            name: playerName,
            avatar: participantAvatar || undefined,
          }),
        });
        if (!response.ok) return;
        const updated = normalizeParty(await response.json());
        if (!cancelled && updated) setParty(updated);
      } catch (error) {
        console.error("Présence participant indisponible", error);
      }
    }

    sendPresence();
    const timer = window.setInterval(sendPresence, 12_000);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [code, playerName, participantId, participantAvatar]);

  useEffect(() => {
    if (!code) return;

    async function loadParty() {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 10_000);

      try {
        setLoadError("");
        const response = await fetch(
          `/mixparty-api/party/${encodeURIComponent(code)}`,
          {
            cache: "no-store",
            headers: { "cache-control": "no-cache" },
            signal: controller.signal,
          }
        );

        if (!response.ok) {
          throw new Error(`Erreur API ${response.status}`);
        }

        const data = await response.json();
        const normalized = normalizeParty(data);

        if (!normalized) {
          throw new Error("Soirée introuvable ou réponse incomplète");
        }

        setParty(normalized);
      } catch (error) {
        console.error("Impossible de charger la soirée", error);
        setLoadError(
          error instanceof DOMException && error.name === "AbortError"
            ? "Le chargement de la soirée a dépassé 10 secondes. Appuie sur Réessayer."
            : "Impossible de charger la soirée. Appuie sur Réessayer."
        );
      } finally {
        window.clearTimeout(timeoutId);
      }
    }

    loadParty();

    const socket = io(getSocketUrl(), {
      path: getSocketPath(),
      transports: ["websocket", "polling"],
    });
    socketRef.current = socket;

    socket.on("connect", () => {
      const creatorToken = localStorage.getItem(`mixparty_creator_${code}`) || "";
      socket.emit("join_party_room", { code, creatorToken });
      socket.emit("request_playback_sync", code);
    });

    socket.on("playback_role", ({ controller }: { controller: boolean }) => {
      isPlaybackControllerRef.current = controller;
      setIsPlaybackController(controller);
    });

    socket.on(
      "playback_control_command",
      ({ code: commandCode, action }: { code?: string; action?: string }) => {
        if (String(commandCode || "").toUpperCase() !== code) return;

        if (action === "play") {
          playerRef.current?.playVideo?.();
          return;
        }

        if (action === "pause") {
          playerRef.current?.pauseVideo?.();
          return;
        }

        if (action === "next") {
          void nextSong();
          return;
        }

        if (action === "previous") {
          void previousSong();
        }
      }
    );

    socket.on("playback_sync", (payload: { code: string; videoId: string; state: number; time: number }) => {
      if (payload.code !== code || payload.videoId !== party?.currentSong?.videoId) return;
      setRemotePlayback({ state: payload.state, time: payload.time, receivedAt: Date.now() });
      if (!playerRef.current || !isPlaybackControllerRef.current) return;
      applyingRemotePlaybackRef.current = true;
      try {
        const currentTime = Number(playerRef.current.getCurrentTime?.() || 0);
        if (Math.abs(currentTime - payload.time) > 1.25) playerRef.current.seekTo(payload.time, true);
        if (payload.state === 1) playerRef.current.playVideo();
        if (payload.state === 2) playerRef.current.pauseVideo();
      } finally {
        window.setTimeout(() => { applyingRemotePlaybackRef.current = false; }, 400);
      }
    });

    socket.on("provide_playback_sync", () => {
      if (!isPlaybackControllerRef.current || !playerRef.current || !party?.currentSong?.videoId) return;
      socket.emit("playback_sync", {
        code,
        videoId: party.currentSong.videoId,
        state: playerRef.current.getPlayerState?.() ?? 2,
        time: playerRef.current.getCurrentTime?.() ?? 0,
      });
    });

    socket.on(
      "party_ended",
      (payload: { code?: string; result?: unknown }) => {
        if (String(payload?.code || "").toUpperCase() !== String(code).toUpperCase()) {
          return;
        }

        openPartyResult(payload?.result);
      },
    );

    socket.on(
      "party_updated",
      (updatedParty) => {
        if (updatedParty.code === code) {
          console.log(
            "🔥 PARTY UPDATE",
            updatedParty
          );

          setParty(normalizeParty(updatedParty));
        }
      }
    );

    return () => {
      socketRef.current = null;
      socket.disconnect();
    };
  }, [code, party?.currentSong?.videoId]);

  const queueSignature = (party?.songs || []).map((song) => song.videoId).join("|");
  const historySignature = (party?.history || []).map((song) => song.videoId).join("|");

  useEffect(() => {
    const currentSong = party?.currentSong;

    if (!currentSong?.title) {
      setSuggestions([]);
      return;
    }

    const activeSong = currentSong;
    const controller = new AbortController();

    async function loadSuggestions() {
      setLoadingSuggestions(true);

      try {
        const existingIds = new Set([
          activeSong.videoId,
          ...(party?.songs || []).map((song) => song.videoId),
          ...(party?.history || []).map((song) => song.videoId),
        ]);

        const storedPool = Array.isArray(activeSong.suggestionPool)
          ? activeSong.suggestionPool
          : [];

        const availableFromPool = storedPool
          .filter((video) => video?.id && !existingIds.has(video.id))
          .map((video) => ({
            ...video,
            sourceQuery: activeSong.sourceQuery || video.sourceQuery,
            suggestionPool: storedPool,
          }));

        const rotationSeed = `${activeSong.videoId}|${queueSignature}|${historySignature}`;
        const immediateSuggestions = rotateSuggestions(availableFromPool, rotationSeed).slice(0, 4);

        if (immediateSuggestions.length >= 4) {
          console.log("🎵 Suggestions instantanées depuis la recherche initiale", {
            sourceQuery: activeSong.sourceQuery,
            disponibles: immediateSuggestions.length,
          });
          setSuggestions(immediateSuggestions);
          return;
        }

        const cleanTitle = activeSong.title
          .replace(/\([^)]*(official|clip|lyrics|audio)[^)]*\)/gi, "")
          .replace(/\[[^\]]*(official|clip|lyrics|audio)[^\]]*\]/gi, "")
          .trim();
        const fallbackQuery = activeSong.sourceQuery?.trim() ||
          (cleanTitle.includes("-")
            ? cleanTitle.split("-")[0].trim()
            : cleanTitle.split(" ").slice(0, 3).join(" "));

        const response = await fetch(
          `${getApiBaseUrl()}/search/youtube?q=${encodeURIComponent(fallbackQuery)}`,
          { signal: controller.signal }
        );
        const data = await response.json();
        const fetchedPool = Array.isArray(data) ? data : [];

        const merged = [...immediateSuggestions];
        for (const video of fetchedPool) {
          if (!video?.id || existingIds.has(video.id) || merged.some((item) => item.id === video.id)) continue;
          merged.push({
            ...video,
            sourceQuery: fallbackQuery,
            suggestionPool: fetchedPool,
          });
          if (merged.length >= 4) break;
        }

        setSuggestions(merged);
      } catch (error: any) {
        if (error?.name !== "AbortError") {
          console.error("Suggestions MixParty indisponibles", error);
          setSuggestions([]);
        }
      } finally {
        setLoadingSuggestions(false);
      }
    }

    loadSuggestions();

    return () => controller.abort();
  }, [party?.currentSong?.videoId, queueSignature, historySignature]);

  function storePartyResultForImmediateRecap(result: unknown) {
    if (!result || typeof window === "undefined") return;
    try {
      sessionStorage.setItem(
        `mixparty.partyResult.${code}`,
        JSON.stringify(result),
      );
    } catch {
      // Le récap restera récupérable par l'API pour les comptes permanents.
    }
  }

  function openPartyResult(result?: unknown) {
    if (result) storePartyResultForImmediateRecap(result);
    localStorage.removeItem("mixparty.lastParty.v1");
    localStorage.removeItem(`mixparty_creator_${code}`);
    router.push(`/party/${encodeURIComponent(code)}/result`);
  }

  async function endParty() {
    if (!isPartyCreator || endingParty) return;

    const creatorToken =
      localStorage.getItem(`mixparty_creator_${code}`) || "";

    if (!creatorToken) {
      window.alert("Le jeton DJ de cette soirée est introuvable.");
      return;
    }

    setEndingParty(true);

    try {
      const response = await fetch(
        `${getApiBaseUrl()}/party/${encodeURIComponent(code)}/end`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...mixPartyAccountAuthHeader(),
          },
          body: JSON.stringify({
            creatorToken,
            actor: participantId || playerName || "dj",
          }),
        },
      );

      const data = await response.json().catch(() => ({}));

      if (!response.ok || data?.error) {
        throw new Error(
          data?.error || "Impossible de terminer la soirée.",
        );
      }

      setEndPartyConfirmOpen(false);
      openPartyResult(data?.result);
    } catch (error) {
      console.error("Fin de soirée MixParty impossible", error);
      window.alert(
        error instanceof Error
          ? error.message
          : "Impossible de terminer la soirée.",
      );
    } finally {
      setEndingParty(false);
    }
  }

  async function joinParty() {
    if (!name.trim() || joining) return;

    setJoining(true);

    try {
      const response = await fetch(
      `${getApiBaseUrl()}/party/${code}/join`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...mixPartyAccountAuthHeader(),
        },
        body: JSON.stringify({
          id: participantId,
          name: name.trim(),
          avatar: participantAvatar || undefined,
        })
      }
    );

    const updated = await response.json();

    localStorage.setItem(
      "playerName",
      name.trim()
    );

    const isCreator = Boolean(localStorage.getItem(`mixparty_creator_${code}`));
    localStorage.setItem(
      "mixparty.lastParty.v1",
      JSON.stringify({ code, role: isCreator ? "dj" : "guest", name: name.trim(), savedAt: Date.now() })
    );

    setPlayerName(name.trim());

    setParty(updated);

      setName("");
    } finally {
      setJoining(false);
    }
  }

  async function handleProfilePhotoUpload(file: File | null) {
    if (!file || !file.type.startsWith("image/")) return;
    setUploadingAvatar(true);

    try {
      const source = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result || ""));
        reader.onerror = reject;
        reader.readAsDataURL(file);
      });

      const image = await new Promise<HTMLImageElement>((resolve, reject) => {
        const next = new Image();
        next.onload = () => resolve(next);
        next.onerror = reject;
        next.src = source;
      });

      const canvas = document.createElement("canvas");
      canvas.width = 128;
      canvas.height = 128;
      const context = canvas.getContext("2d");
      if (!context) return;

      const side = Math.min(image.width, image.height);
      const sx = (image.width - side) / 2;
      const sy = (image.height - side) / 2;
      context.drawImage(image, sx, sy, side, side, 0, 0, 128, 128);
      const compressed = canvas.toDataURL("image/webp", 0.72);

      localStorage.setItem("mixparty.profile.photo.v1", compressed);
      setParticipantAvatar(compressed);
    } catch (error) {
      console.error("Impossible de préparer la photo de profil", error);
      window.alert("Impossible d’utiliser cette image. Essaie avec une autre photo.");
    } finally {
      setUploadingAvatar(false);
    }
  }

  function handleProfilePhotoSelection(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const file = event.target.files?.[0] || null;
    void handleProfilePhotoUpload(file);
    event.target.value = "";
  }

  async function loadKaraokeCatalog(
    query = karaokeCatalogSearch,
    options?: { append?: boolean }
  ) {
    const append = Boolean(options?.append);

    if (append) {
      if (karaokeLoadingMore || !karaokeHasMore) return;
      setKaraokeLoadingMore(true);
    } else {
      setKaraokeCatalogLoading(true);
      setKaraokeCatalogError("");
    }

    try {
      // V3 Performance :
      // on ne charge plus tout le catalogue d'un coup.
      // 250 morceaux suffisent pour l'affichage initial, puis on charge la suite
      // uniquement si l'utilisateur la demande.
      const isMobile = typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches;
      const pageSize = isMobile ? 180 : 300;
      const offset = append ? karaokeLoadedOffset : 0;

      const params = new URLSearchParams();
      params.set("limit", String(pageSize));
      params.set("offset", String(offset));
      if (query.trim()) params.set("q", query.trim());

      const response = await fetch(
        `${getApiBaseUrl()}/partybrain/karaoke-lyrics-audit/ready?${params.toString()}`,
        { cache: "no-store" }
      );

      const data = (await response.json()) as KaraokeCatalogResponse;

      if (!response.ok) {
        throw new Error(
          (data as any)?.error || "Catalogue Karaoké indisponible"
        );
      }

      const nextItems = Array.isArray(data.items) ? data.items : [];
      const totalReady = Number(data.totalReady || 0);
      const matched = Number(data.matched || 0);
      const returned = Number(data.returned || nextItems.length || 0);
      const nextOffset =
        Number.isFinite(Number(data.nextOffset)) && data.nextOffset !== null
          ? Number(data.nextOffset)
          : offset + returned;

      const hasMore =
        typeof data.hasMore === "boolean"
          ? data.hasMore
          : nextOffset < matched;

      setKaraokeCatalog((current) => {
        if (!append || !current) {
          return {
            totalReady,
            matched,
            returned,
            offset,
            limit: pageSize,
            hasMore,
            nextOffset: hasMore ? nextOffset : null,
            query,
            items: nextItems,
          };
        }

        const merged = new Map<string, KaraokeCatalogSong>();
        for (const item of current.items || []) merged.set(item.videoId, item);
        for (const item of nextItems) merged.set(item.videoId, item);

        const items = Array.from(merged.values());

        return {
          totalReady,
          matched,
          returned: items.length,
          offset: 0,
          limit: pageSize,
          hasMore,
          nextOffset: hasMore ? nextOffset : null,
          query,
          items,
        };
      });

      setKaraokeLoadedOffset(nextOffset);
      setKaraokeHasMore(hasMore);
    } catch (error) {
      setKaraokeCatalogError(
        error instanceof Error ? error.message : "Catalogue Karaoké indisponible"
      );
    } finally {
      if (append) setKaraokeLoadingMore(false);
      else setKaraokeCatalogLoading(false);
    }
  }

  async function loadMoreKaraokeCatalog() {
    await loadKaraokeCatalog(karaokeDebouncedSearch, { append: true });
  }




  useEffect(() => {
    const timer = window.setTimeout(() => {
      setKaraokeDebouncedSearch(karaokeCatalogSearch.trim());
    }, 220);

    return () => window.clearTimeout(timer);
  }, [karaokeCatalogSearch]);

  useEffect(() => {
    if (!KARAOKE_ENABLED) return;
    if (!karaokeMode && activeMobileTab !== "karaoke") return;

    // Recherche instantanée côté utilisateur, mais requête API temporisée
    // pour ne pas envoyer une requête à chaque touche.
    void loadKaraokeCatalog(karaokeDebouncedSearch);
  }, [karaokeDebouncedSearch]);




  useEffect(() => {
    if (!KARAOKE_ENABLED) return;
    if (!karaokeCatalog) return;
    if (!karaokeHasMore || karaokeLoadingMore || karaokeCatalogLoading) return;
    if (karaokeUserInteracting) return;

    if (karaokeBackgroundLoadTimerRef.current !== null) {
      window.clearTimeout(karaokeBackgroundLoadTimerRef.current);
    }

    const isMobile = window.matchMedia("(max-width: 767px)").matches;
    const delay = isMobile ? 900 : 260;

    karaokeBackgroundLoadTimerRef.current = window.setTimeout(() => {
      const run = () => {
        if (!karaokeUserInteracting) {
          void loadMoreKaraokeCatalog();
        }
      };

      const requestIdle = (window as any).requestIdleCallback;
      if (typeof requestIdle === "function") {
        requestIdle(run, { timeout: 1200 });
      } else {
        run();
      }
    }, delay);

    return () => {
      if (karaokeBackgroundLoadTimerRef.current !== null) {
        window.clearTimeout(karaokeBackgroundLoadTimerRef.current);
        karaokeBackgroundLoadTimerRef.current = null;
      }
    };
  }, [
    karaokeCatalog?.items.length,
    karaokeHasMore,
    karaokeLoadingMore,
    karaokeCatalogLoading,
    karaokeDebouncedSearch,
    karaokeUserInteracting,
  ]);

  function activateKaraokeMode() {
    if (!KARAOKE_ENABLED) return;
    setKaraokeMode(true);
    setResults([]);
    setSearchInsight(null);

    if (!karaokeCatalog && !karaokeCatalogLoading) {
      setKaraokeDebouncedSearch("");
      void loadKaraokeCatalog("");
    }
  }

  function deactivateKaraokeMode() {
    setKaraokeMode(false);
    setKaraokeCatalogSearch("");
    setKaraokeLetterFilter("ALL");
    setKaraokeScreenOpen(false);
  }

  function openKaraokeScreen() {
    if (!KARAOKE_ENABLED) return;
    const karaokeUrl = `${window.location.origin}/party/${encodeURIComponent(code)}/karaoke`;

    // Sur téléphone, on garde la salle DJ montée dans la même page.
    // Le lecteur YouTube continue donc de tourner pendant que l'écran Karaoké est affiché.
    if (window.matchMedia("(max-width: 767px)").matches) {
      setKaraokeScreenOpen(true);
      return;
    }

    window.open(karaokeUrl, "_blank", "noopener,noreferrer");
  }

  function addKaraokeCatalogSong(song: KaraokeCatalogSong) {
    if (!KARAOKE_ENABLED) return;

    const alreadyInPlaylist =
      party?.currentSong?.videoId === song.videoId ||
      (party?.songs || []).some(
        (queuedSong) => !queuedSong.played && queuedSong.videoId === song.videoId
      );

    if (alreadyInPlaylist) return;

    void addYoutubeSong({
      id: song.videoId,
      title: song.title,
      thumbnail: song.thumbnail || MIXPARTY_DEFAULT_COVER,
      durationSeconds: song.durationSeconds,
      artistName: song.artistName,
      albumName: song.matchedAlbumName || undefined,
      sourceQuery: "catalogue karaoké",
      suggestionPool: [],
    });
  }

  async function searchYoutube(
    queryOverride?: string,
    options?: { updateInput?: boolean; categoryLabel?: string | null },
  ) {
    const query = String(queryOverride ?? search).trim();
    if (!query || searching) return;

    const updateInput = options?.updateInput !== false;
    if (updateInput && query !== search) {
      setSearch(query);
    }

    setActiveSearchCategory(options?.categoryLabel || null);
    setMobileSearchError("");
    setSearching(true);

    try {
      const [response, insightResponse] = await Promise.all([
        fetch(`${getApiBaseUrl()}/search/youtube?q=${encodeURIComponent(query)}&partyCode=${encodeURIComponent(code)}&actor=${encodeURIComponent(participantId || playerName || "guest")}`),
        fetch(`${getApiBaseUrl()}/partybrain/intelligence/insights/search?q=${encodeURIComponent(query)}`),
      ]);

      const data = await response.json().catch(() => []);

      if (!response.ok) {
        throw new Error(
          typeof data?.error === "string"
            ? data.error
            : "La recherche est momentanément indisponible.",
        );
      }

      if (insightResponse.ok) {
        setSearchInsight(await insightResponse.json());
      } else {
        setSearchInsight(null);
      }

      const pool = Array.isArray(data)
        ? data.filter((video) => !isCompilationLikeDisplayedResult(video))
        : [];

      setResults(
        pool.map((video) => ({
          ...video,
          sourceQuery: query,
          suggestionPool: pool,
        })),
      );

      if (pool.length === 0) {
        setMobileSearchError(
          `Aucun morceau trouvé pour « ${query} ». Essaie le titre exact ou le nom de l’artiste.`,
        );
      }
    } catch (error) {
      console.error("Recherche MixParty indisponible", error);
      setResults([]);
      setSearchInsight(null);
      setMobileSearchError(
        error instanceof Error
          ? error.message
          : "La recherche est momentanément indisponible.",
      );
    } finally {
      setSearching(false);
    }
  }


  function searchArtistFromSuggestion(artistName: string) {
    const query = String(artistName || "").trim();
    if (!query || searching) return;

    // Le clic sur un artiste lance bien sa recherche, mais ne laisse pas son nom
    // dans le champ : l'autocomplétion se referme et les suggestions reviennent.
    setSearch("");
    setActiveSearchCategory(null);
    void searchYoutube(query, { updateInput: false });
  }


  useEffect(() => {
    if (karaokeMode) return;

    const isDesktop =
      typeof window !== "undefined" &&
      window.matchMedia("(min-width: 768px)").matches;

    // Mobile : uniquement dans l'onglet Ajouter.
    // Desktop : la recherche est toujours visible, donc l'autocomplétion doit
    // fonctionner même si activeMobileTab reste sur "playback".
    if (!isDesktop && activeMobileTab !== "add") return;

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setArtistSuggestionsLoading(true);
      try {
        const query = search.trim();
        const response = await fetch(
          `${getApiBaseUrl()}/search/artists?q=${encodeURIComponent(query)}&limit=10`,
          { signal: controller.signal },
        );

        const data = await response.json();
        if (!response.ok || !Array.isArray(data)) {
          setArtistSuggestions([]);
          return;
        }

        const normalizedPrefix = query
          .normalize("NFD")
          .replace(/[\u0300-\u036f]/g, "")
          .toLowerCase();

        setArtistSuggestions(
          data.filter((artist: any) => {
            const artistName = String(artist?.name || "");
            return (
              isUsableDisplayedArtistName(artistName) &&
              artistName
                .normalize("NFD")
                .replace(/[\u0300-\u036f]/g, "")
                .toLowerCase()
                .startsWith(normalizedPrefix)
            );
          }),
        );
      } catch (error: any) {
        if (error?.name !== "AbortError") {
          console.error("Suggestions artistes indisponibles", error);
          setArtistSuggestions([]);
        }
      } finally {
        if (!controller.signal.aborted) {
          setArtistSuggestionsLoading(false);
        }
      }
    }, search.trim() ? 320 : 80);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [activeMobileTab, karaokeMode, search]);

  async function addYoutubeSong(video: any, additionSource: "manual_search" | "partybrain_suggestion" = "manual_search") {
    if (addingVideoId) return;

    setAddingVideoId(video.id);

    try {
      const response = await fetch(
      `${getApiBaseUrl()}/party/${code}/song`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...mixPartyAccountAuthHeader(),
        },
        body: JSON.stringify({
          song: video.title,
          videoId: video.id,
          thumbnail: video.thumbnail,
          addedBy: playerName || "Inconnu",
addedById: participantId || undefined,
sourceQuery: video.sourceQuery || search.trim(),
          artistName: video.artistName,
          featuredArtistNames: video.featuredArtistNames,
          albumName: video.albumName,
          metadataSource: video.metadataSource,
          metadataConfidence: video.metadataConfidence,
          durationSeconds: video.durationSeconds,
          additionSource,
          suggestionPool: Array.isArray(video.suggestionPool)
            ? video.suggestionPool.map((item: any) => ({
                id: item.id,
                title: item.title,
                thumbnail: item.thumbnail,
                channelTitle: item.channelTitle,
                durationSeconds: item.durationSeconds,
                artistName: item.artistName,
                featuredArtistNames: item.featuredArtistNames,
                albumName: item.albumName,
                metadataSource: item.metadataSource,
                metadataConfidence: item.metadataConfidence,
              }))
            : []
        })
      }
    );

    const updated = await response.json();

      if (!response.ok || updated?.error) {
        console.error(updated?.error || "Impossible d’ajouter la musique");
        return;
      }

      // Comportement historique MixParty :
      // si aucune musique n'est encore en lecture, la première musique ajoutée
      // devient immédiatement la musique courante via la route DJ existante.
      // On ne touche pas au moteur YouTube : on déclenche uniquement /next,
      // exactement comme le bouton "Suivant / Lancer le DJ".
      const shouldStartFirstSong =
        !party?.currentSong &&
        Array.isArray(updated?.songs) &&
        updated.songs.some((song: Song) => !song.played);

      if (shouldStartFirstSong) {
        try {
          const startResponse = await fetch(
            `${getApiBaseUrl()}/party/${code}/next`,
            {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorToken: localStorage.getItem(`mixparty_creator_${code}`) || "",
        }),
      },
          );

          const startedParty = await startResponse.json();

          if (startResponse.ok && !startedParty?.error) {
            setParty(startedParty);
            switchMobileTab("playback");
          } else {
            setParty(updated);
          }
        } catch (startError) {
          console.error("Démarrage automatique de la première musique impossible", startError);
          setParty(updated);
        }
      } else {
        setParty(updated);
      }

      setResults((current) => current.filter((item) => item.id !== video.id));
      setSuggestions((current) => current.filter((item) => item.id !== video.id));
      setRecentlyAddedVideoId(video.id);
      window.setTimeout(() => {
        setRecentlyAddedVideoId((current) => (current === video.id ? null : current));
      }, 1800);
    } finally {
      setAddingVideoId(null);
    }
  }
async function performRemoveSong(index: number, song: Song) {
  const creatorToken =
    localStorage.getItem(`mixparty_creator_${code}`) || "";

  setRemovingQueuedSong(true);

  try {
    const response = await fetch(
      `${getApiBaseUrl()}/party/${code}/song/${index}`,
      {
        method: "DELETE",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          participantId,
          creatorToken,
          actor: participantId || playerName,
        }),
      }
    );

    const updated = await response.json();

    if (!response.ok || updated.error) {
      showQueueActionMessage(
        updated.error ||
        "Impossible de supprimer cette musique."
      );
      return;
    }

    const normalized = normalizeParty(updated);

    if (normalized) {
      setParty(normalized);
    }

    setPendingMobileRemoval(null);
  } catch (error) {
    console.error("Suppression chanson impossible", error);
    showQueueActionMessage(
      "Impossible de supprimer cette musique pour le moment."
    );
  } finally {
    setRemovingQueuedSong(false);
  }
}

async function removeSong(index: number, song: Song) {
  const creatorToken =
    localStorage.getItem(`mixparty_creator_${code}`) || "";

  const isCreator = Boolean(creatorToken);

  const isOwner = Boolean(
    song.addedById &&
    participantId &&
    song.addedById === participantId
  );

  if (!isCreator && !isOwner) {
    showQueueActionMessage(
      "Tu peux supprimer uniquement les musiques que tu as ajoutées."
    );
    return;
  }

  if (isMobileViewport()) {
    setPendingMobileRemoval({ index, song });
    return;
  }

  const confirmed = window.confirm(
    `Supprimer « ${song.title} » de la file ?`
  );

  if (!confirmed) return;
  await performRemoveSong(index, song);
}

  async function vote(index: number) {
    const votedSong = party?.songs[index];
    if (!votedSong || !playerName.trim()) return;

    const normalizedPlayerName = playerName.trim().toLowerCase();
    const hasAlreadyVoted =
      Boolean(participantId && Array.isArray(votedSong.voterIds) && votedSong.voterIds.includes(participantId)) ||
      Array.isArray(votedSong.voters) &&
      votedSong.voters.some(
        (voter) => String(voter || "").trim().toLowerCase() === normalizedPlayerName,
      );

    // Le coeur fonctionne comme un vrai toggle :
    // 1er appui = vote, 2e appui = retrait du vote.
    if (!hasAlreadyVoted) {
      const burstId = `${votedSong.videoId}-${votedSong.addedAt}`;
      setVoteBurst(burstId);
      window.setTimeout(
        () => setVoteBurst((current) => current === burstId ? null : current),
        700,
      );
    }

    const action = hasAlreadyVoted ? "downvote" : "vote";
    const response = await fetch(
      `${getApiBaseUrl()}/party/${code}/song/${index}/${action}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...mixPartyAccountAuthHeader(),
        },
        body: JSON.stringify({
          name: playerName,
          participantId,
          avatar: participantAvatar || undefined,
        }),
      },
    );

    const updated = await response.json();

    if (updated.error) {
      showQueueActionMessage(updated.error);
      return;
    }

    setParty(updated);
  }

  async function playSong(index: number) {
    const response = await fetch(
      `${getApiBaseUrl()}/party/${code}/play/${index}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorToken: localStorage.getItem(`mixparty_creator_${code}`) || "",
        }),
      }
    );

    const updated = await response.json();

    setParty(updated);
  }

  async function togglePartyBrainAutoRelay() {
    if (!isPlaybackController || partyBrainRelayUpdating) return;

    const enabled = !Boolean(party?.partyBrainAutoRelayEnabled);
    const creatorToken =
      localStorage.getItem(`mixparty_creator_${code}`) || "";

    if (!creatorToken) {
      window.alert("Le contrôle PartyBrain est réservé au créateur de la soirée.");
      return;
    }

    setPartyBrainRelayUpdating(true);

    try {
      const response = await fetch(
        `${getApiBaseUrl()}/party/${code}/partybrain/auto-relay`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            enabled,
            creatorToken,
            actor: participantId || playerName,
          }),
        }
      );

      const updated = await response.json();

      if (!response.ok || updated.error) {
        window.alert(updated.error || "Impossible de modifier le relais PartyBrain.");
        return;
      }

      const normalized = normalizeParty(updated);
      if (normalized) setParty(normalized);
    } catch (error) {
      console.error("Relais PartyBrain indisponible", error);
      window.alert("Impossible de joindre PartyBrain pour le moment.");
    } finally {
      setPartyBrainRelayUpdating(false);
    }
  }

  async function toggleClipDisplay() {
    if (!isPlaybackController || clipDisplayUpdating) return;

    const creatorToken = localStorage.getItem(`mixparty_creator_${code}`) || "";
    if (!creatorToken) {
      window.alert("Le réglage du clip est réservé au créateur de la soirée.");
      return;
    }

    setClipDisplayUpdating(true);
    try {
      const response = await fetch(`${getApiBaseUrl()}/party/${code}/display/clip`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          enabled: !Boolean(party?.showYoutubeClip),
          creatorToken,
        }),
      });
      const data = await response.json();
      if (!response.ok || data.error) {
        window.alert(data.error || "Impossible de modifier l’affichage du clip.");
        return;
      }
      const normalized = normalizeParty(data);
      if (normalized) setParty(normalized);
    } catch (error) {
      console.error("Réglage du clip indisponible", error);
      window.alert("Impossible de modifier l’affichage du clip pour le moment.");
    } finally {
      setClipDisplayUpdating(false);
    }
  }

  async function previousSong() {
    try {
      const response = await fetch(`${getApiBaseUrl()}/party/${code}/previous`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorToken: localStorage.getItem(`mixparty_creator_${code}`) || "",
        }),
      });

      const updated = await response.json();

      if (!response.ok || updated.error) {
        console.log(updated.error || "Impossible de revenir au morceau précédent");
        return;
      }

      const normalized = normalizeParty(updated);
      if (normalized) setParty(normalized);
    } catch (error) {
      console.error("Retour morceau précédent impossible", error);
    }
  }

  async function nextSong() {
    if (changingSongRef.current) {
      return;
    }

    changingSongRef.current = true;

    try {
      const response = await fetch(
        `${getApiBaseUrl()}/party/${code}/next`,
        {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          creatorToken: localStorage.getItem(`mixparty_creator_${code}`) || "",
        }),
      }
      );

      const updated = await response.json();

      if (updated.error) {
        console.log(updated.error);

        changingSongRef.current = false;

        return;
      }

      setParty(updated);

      setTimeout(() => {
        changingSongRef.current = false;
      }, 3000);
    } catch (error) {
      console.error(error);

      changingSongRef.current = false;
    }
  }

  function formatPlaybackTime(value: number) {
    const safeValue = Math.max(0, Number.isFinite(value) ? value : 0);
    return `${Math.floor(safeValue / 60)}:${String(Math.floor(safeValue % 60)).padStart(2, "0")}`;
  }

  function seekPlayback(value: number) {
    if (!isPlaybackController || !playerRef.current) return;
    const duration = Number(playerRef.current.getDuration?.() || tvPlayback.duration || 0);
    const nextTime = Math.max(0, Math.min(duration || value, value));
    playerRef.current.seekTo?.(nextTime, true);
    setTvPlayback((current) => ({ ...current, time: nextTime, duration: duration || current.duration }));
  }

  async function copyInvitation() {
    if (!shareUrl) return;

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copie ce lien", shareUrl);
    }
  }

  async function shareInvitation() {
    const url = shareUrl || `${window.location.origin}/party/${party?.code || code}`;

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Rejoins ma soirée MixParty ${party?.code || code}`,
          text: `Rejoins la soirée MixParty avec le code ${party?.code || code}.`,
          url,
        });
        return;
      } catch (error) {
        if ((error as DOMException)?.name === "AbortError") return;
      }
    }

    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      window.prompt("Copie ce lien", url);
    }
  }

  useEffect(() => {
    if (!isPlaybackController || !playerHostElement) return;

    let cancelled = false;
    const playerHost = playerHostElement;

    setYoutubeError(null);
    addPlayerAudit("PLAYER_EFFECT_START", "conteneur prêt");

    function destroyPlayer() {
      const player = playerRef.current;
      playerRef.current = null;
      playerReadyRef.current = false;
      loadedVideoIdRef.current = "";

      if (player) {
        try {
          addPlayerAudit("DESTROY_PLAYER", "fin de session ou changement de contrôleur");
          player.destroy?.();
        } catch (error) {
          console.warn("Nettoyage du lecteur YouTube ignoré", error);
        }
      }

      try { playerHost.replaceChildren(); } catch {}
    }

    function createPlayer() {
      if (cancelled || !window.YT?.Player || playerRef.current) return;

      const firstVideoId = currentVideoIdRef.current || pendingVideoIdRef.current || party?.currentSong?.videoId || "";
      const mount = document.createElement("div");
      mount.dataset.youtubeMount = "persistent";
      playerHost.replaceChildren(mount);
      addPlayerAudit("CREATE_PLAYER", firstVideoId ? `iframe unique avec ${firstVideoId}` : "iframe vide");

      const options: any = {
        width: "100%",
        height: "100%",
        host: "https://www.youtube.com",
        playerVars: {
          autoplay: 1,
          enablejsapi: 1,
          playsinline: 1,
          controls: 1,
          fs: 1,
          disablekb: 0,
          rel: 0,
          origin: window.location.origin,
        },
        events: {
          onReady: (event: any) => {
            if (cancelled) return;
            playerReadyRef.current = true;
            forceYoutubeVolume(event.target);
            setYoutubeError(null);
            addPlayerAudit("READY", firstVideoId || "sans vidéo");

            const iframe = event.target?.getIframe?.();
            if (iframe) {
              // Quand la vidéo YouTube est visible, on laisse les contrôles natifs YouTube
              // entièrement accessibles et on ne place aucun overlay MixParty au-dessus.
              iframe.setAttribute(
                "allow",
                "autoplay; encrypted-media; picture-in-picture; fullscreen",
              );
              iframe.setAttribute("allowfullscreen", "true");
              iframe.setAttribute("referrerpolicy", "strict-origin-when-cross-origin");
            }

            const pending = pendingVideoIdRef.current || currentVideoIdRef.current;
            if (pending && pending !== loadedVideoIdRef.current) {
              pendingVideoIdRef.current = "";
              loadedVideoIdRef.current = pending;
              addPlayerAudit("LOAD_PENDING", pending);
              event.target?.loadVideoById?.(pending);
              forceYoutubeVolume(event.target);
            }

            socketRef.current?.emit("request_playback_sync", code);
            if (djModeActiveRef.current) {
              addPlayerAudit("PLAY_REQUEST", "onReady + mode DJ");
              try { event.target?.playVideo?.(); } catch {}
            }
          },
          onStateChange: (event: any) => {
            if (cancelled) return;
            const labels: Record<number, string> = { [-1]: "UNSTARTED", 0: "ENDED", 1: "PLAYING", 2: "PAUSED", 3: "BUFFERING", 5: "CUED" };
            addPlayerAudit(labels[event.data] || `STATE_${event.data}`, currentVideoIdRef.current || loadedVideoIdRef.current);

            if (!applyingRemotePlaybackRef.current && isPlaybackControllerRef.current) {
              socketRef.current?.emit("playback_sync", {
                code,
                videoId: currentVideoIdRef.current || loadedVideoIdRef.current,
                state: event.data,
                time: playerRef.current?.getCurrentTime?.() ?? 0,
              });
            }

            if (event.data === 1) {
              forceYoutubeVolume(event.target);
              setResumeRequired(false);
            }
            if (djModeActiveRef.current && isPlaybackControllerRef.current && (event.data === 2 || event.data === 5)) {
              window.setTimeout(() => {
                const state = playerRef.current?.getPlayerState?.();
                if (state !== 1 && currentVideoIdRef.current) {
                  addPlayerAudit("AUTOPLAY_NOT_STARTED", `état ${state}`);
                  setResumeRequired(true);
                }
              }, 1200);
            }
            if (event.data === 0 && isPlaybackControllerRef.current) {
              addPlayerAudit("NEXT_SONG_REQUEST", "événement ENDED");
              nextSong();
            }
          },
          onError: (event: any) => {
            if (cancelled) return;
            const errorCode = Number(event.data);
            console.warn("Erreur lecteur YouTube", { errorCode, videoId: currentVideoIdRef.current });
            addPlayerAudit("ERROR", String(errorCode));
            setYoutubeError(Number.isFinite(errorCode) ? errorCode : -1);
          },
        },
      };

      if (firstVideoId) {
        options.videoId = firstVideoId;
        loadedVideoIdRef.current = firstVideoId;
      }
      playerRef.current = new window.YT.Player(mount, options);
    }

    if (window.YT?.Player) {
      createPlayer();
    } else {
      const existingScript = document.querySelector<HTMLScriptElement>('script[src="https://www.youtube.com/iframe_api"]');
      const previousReady = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => {
        if (typeof previousReady === "function") previousReady();
        createPlayer();
      };
      if (!existingScript) {
        const tag = document.createElement("script");
        tag.src = "https://www.youtube.com/iframe_api";
        tag.async = true;
        document.head.appendChild(tag);
      }
    }

    return () => {
      cancelled = true;
      destroyPlayer();
    };
  }, [isPlaybackController, playerHostElement, code]);

  useEffect(() => {
    const nextVideoId = party?.currentSong?.videoId || "";
    if (!nextVideoId || !isPlaybackController) return;

    currentVideoIdRef.current = nextVideoId;
    setYoutubeError(null);

    const player = playerRef.current;
    if (!player || !playerReadyRef.current) {
      pendingVideoIdRef.current = nextVideoId;
      addPlayerAudit("QUEUE_VIDEO", `${nextVideoId} en attente du lecteur`);
      return;
    }

    if (loadedVideoIdRef.current === nextVideoId) {
      addPlayerAudit("KEEP_PLAYER", `déjà chargé ${nextVideoId}`);
      return;
    }

    loadedVideoIdRef.current = nextVideoId;
    pendingVideoIdRef.current = "";
    addPlayerAudit("LOAD_VIDEO_BY_ID", nextVideoId);
    try {
      player.loadVideoById(nextVideoId);
      forceYoutubeVolume(player);
    } catch (error) {
      console.warn("Chargement de la vidéo suivante impossible", error);
      addPlayerAudit("LOAD_VIDEO_FAILED", nextVideoId);
    }
  }, [party?.currentSong?.videoId, isPlaybackController]);

  useEffect(() => {
    if (!party?.currentSong?.videoId) return;
    const interval = window.setInterval(() => {
      if (!isPlaybackControllerRef.current || !playerRef.current) return;
      socketRef.current?.emit("playback_sync", {
        code,
        videoId: party.currentSong!.videoId,
        state: playerRef.current.getPlayerState?.() ?? 2,
        time: playerRef.current.getCurrentTime?.() ?? 0,
      });
    }, 2000);
    return () => window.clearInterval(interval);
  }, [code, party?.currentSong?.videoId]);

  async function requestWakeLock() {
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible") return;
    try {
      await wakeLockRef.current?.release?.();
      wakeLockRef.current = await (navigator as any).wakeLock.request("screen");
      setWakeLockActive(true);
      wakeLockRef.current.addEventListener?.("release", () => setWakeLockActive(false));
    } catch (error) {
      console.warn("Wake Lock indisponible", error);
      setWakeLockActive(false);
    }
  }

  async function activateDjMode() {
    setDjModeActive(true);
    setDjModeStartedAt(Date.now());
    setResumeRequired(false);
    await requestWakeLock();
    try {
      await document.documentElement.requestFullscreen?.();
    } catch (error) {
      console.warn("Plein écran indisponible", error);
    }
    try {
      forceYoutubeVolume(playerRef.current);
      playerRef.current?.playVideo?.();
    } catch {}
  }

  async function deactivateDjMode() {
    setTvModeActive(false);
    setDjModeActive(false);
    setDjModeStartedAt(null);
    setDjModeElapsed(0);
    setResumeRequired(false);
    try {
      await wakeLockRef.current?.release?.();
    } catch {}
    wakeLockRef.current = null;
    setWakeLockActive(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen?.();
    } catch {}
  }

  function resumePlayback() {
    try {
      forceYoutubeVolume(playerRef.current);
      playerRef.current?.playVideo?.();
      setResumeRequired(false);
      setYoutubeError(null);
    } catch (error) {
      console.warn("Reprise de lecture impossible", error);
    }
  }

  async function activateTvMode() {
    setTvModeActive(true);
    if (!djModeActive) {
      setDjModeActive(true);
      setDjModeStartedAt(Date.now());
      await requestWakeLock();
    }
    try {
      await document.documentElement.requestFullscreen?.();
    } catch (error) {
      console.warn("Plein écran TV indisponible", error);
    }
  }

  async function deactivateTvMode() {
    setTvModeActive(false);
    try {
      if (document.fullscreenElement) await document.exitFullscreen?.();
    } catch {}
  }

  function avatarForInteraction(name: string, participantIdHint?: string) {
    const normalizedName = String(name || "").trim().toLocaleLowerCase("fr-FR");
    const knownProfiles = [
      ...(party?.participantProfiles || []),
      ...(party?.participants || []),
    ];

    const participant = knownProfiles.find((item) =>
      item.id === participantIdHint ||
      String(item.name || "").trim().toLocaleLowerCase("fr-FR") === normalizedName
    );

    if (participant?.avatar) return participant.avatar;
    if (participant?.id) return defaultAvatarForParticipant(participant.id);

    return defaultAvatarForParticipant(
      participantIdHint || normalizedName || "mixparty-guest"
    );
  }

  useEffect(() => {
    if (!party) return;

    const snapshot = interactionSnapshotRef.current;
    const nextInteractions: DjInteraction[] = [];
    const now = Date.now();

    for (const participant of party.participants || []) {
      if (!snapshot.participants.has(participant.id)) {
        nextInteractions.push({
          id: `join-${participant.id}-${now}`,
          kind: "join",
          name: participant.name,
          avatar: participant.avatar || defaultAvatarForParticipant(participant.id),
          detail: "a rejoint la soirée",
          at: now,
        });
      }
    }

    for (const song of party.songs || []) {
      const songKey = `${song.videoId}-${song.addedAt}`;
      if (!snapshot.songs.has(songKey)) {
        nextInteractions.push({
          id: `add-${songKey}`,
          kind: "add",
          name: song.addedBy || "Un invité",
          avatar: avatarForInteraction(song.addedBy || "Un invité", song.addedById),
          detail: `a ajouté ${song.title}`,
          at: Number(song.addedAt || now),
        });
      }

      for (const [voterIndex, voter] of (song.voters || []).entries()) {
        const voterId = song.voterIds?.[voterIndex];
        const voteKey = `${songKey}-${voterId || voter}`;
        if (!snapshot.voters.has(voteKey)) {
          nextInteractions.push({
            id: `vote-${voteKey}-${now}`,
            kind: "vote",
            name: voter,
            avatar: avatarForInteraction(voter, voterId),
            detail: `a voté pour ${song.title}`,
            at: now,
          });
        }
      }
    }

    snapshot.participants = new Set((party.participants || []).map((participant) => participant.id));
    snapshot.songs = new Set((party.songs || []).map((song) => `${song.videoId}-${song.addedAt}`));
    snapshot.voters = new Set(
      (party.songs || []).flatMap((song) =>
        (song.voters || []).map(
          (voter, voterIndex) =>
            `${song.videoId}-${song.addedAt}-${song.voterIds?.[voterIndex] || voter}`,
        ),
      ),
    );

    if (nextInteractions.length) {
      setDjInteractions((current) => [...nextInteractions.reverse(), ...current].slice(0, 12));
    }
  }, [party]);

  useEffect(() => {
    const updateTvPlayback = () => {
      const player = playerRef.current;
      if (player && isPlaybackControllerRef.current) {
        setTvPlayback({
          time: Number(player.getCurrentTime?.() || 0),
          duration: Number(player.getDuration?.() || 0),
          state: Number(player.getPlayerState?.() ?? 2),
        });
        return;
      }

      setTvPlayback((current) => ({
        ...current,
        time: remotePlayback.time + (remotePlayback.state === 1 ? (Date.now() - remotePlayback.receivedAt) / 1000 : 0),
        state: remotePlayback.state,
      }));
    };

    updateTvPlayback();
    const timer = window.setInterval(updateTvPlayback, 500);
    return () => window.clearInterval(timer);
  }, [remotePlayback]);

  useEffect(() => {
    setNetworkOnline(navigator.onLine);
    const onOnline = () => {
      setNetworkOnline(true);
      socketRef.current?.connect?.();
      socketRef.current?.emit("request_playback_sync", code);
    };
    const onOffline = () => setNetworkOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, [code]);

  useEffect(() => {
    let battery: any = null;
    let cancelled = false;
    const updateBattery = () => {
      if (!cancelled && battery) setBatteryLevel(Math.round(Number(battery.level || 0) * 100));
    };
    (navigator as any).getBattery?.().then((value: any) => {
      battery = value;
      updateBattery();
      battery.addEventListener?.("levelchange", updateBattery);
    }).catch(() => {});
    return () => {
      cancelled = true;
      battery?.removeEventListener?.("levelchange", updateBattery);
    };
  }, []);

  useEffect(() => {
    if (!djModeActive || !djModeStartedAt) return;
    const tick = () => setDjModeElapsed(Math.max(0, Date.now() - djModeStartedAt));
    tick();
    const interval = window.setInterval(tick, 1000);
    return () => window.clearInterval(interval);
  }, [djModeActive, djModeStartedAt]);

  useEffect(() => {
    if (!djModeActive) return;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const onVisibilityChange = async () => {
      if (document.visibilityState !== "visible") return;
      await requestWakeLock();
      socketRef.current?.connect?.();
      socketRef.current?.emit("request_playback_sync", code);
      const state = playerRef.current?.getPlayerState?.();
      if (party?.currentSong && state !== 1) setResumeRequired(true);
    };
    window.addEventListener("beforeunload", beforeUnload);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [djModeActive, code, party?.currentSong?.videoId]);

  useEffect(() => () => {
    wakeLockRef.current?.release?.().catch?.(() => {});
  }, []);

  if (!party) {
    return (
      <main className="relative flex min-h-screen items-center justify-center overflow-hidden bg-[#070711] font-[family:var(--font-geist-sans)] text-white">

        <div className="absolute left-1/4 top-1/4 h-72 w-72 rounded-full bg-purple-600/20 blur-[120px]" />

        <div className="absolute bottom-1/4 right-1/4 h-72 w-72 rounded-full bg-orange-500/10 blur-[120px]" />

        <div className="relative flex flex-col items-center gap-5">

          <div className="flex h-20 w-20 animate-pulse items-center justify-center rounded-[26px] bg-gradient-to-br from-purple-600 via-pink-500 to-orange-400 shadow-[0_0_50px_rgba(192,38,211,0.35)]">

            <Music4 className="h-9 w-9 text-white" />

          </div>

          <div className="text-center">

            <p className="text-xl font-black tracking-[0.2em]">
              MIXPARTY
            </p>

            {loadError ? (
              <div className="mt-4 max-w-sm text-center">
                <p className="text-sm leading-6 text-red-200/80">{loadError}</p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-4 overflow-hidden rounded-full border border-white/15 bg-white/10 px-5 py-2 text-sm font-bold transition hover:bg-white/15"
                >
                  Réessayer
                </button>
              </div>
            ) : (
              <p className="mt-2 text-sm text-white/45">
                Préparation de la soirée...
              </p>
            )}

          </div>

        </div>

      </main>
    );
  }

  const songs = party.songs ?? [];
  const queue = [...songs]
    .filter((song) => !song.played)
    .sort((a, b) => {
      if (b.votes !== a.votes) {
        return b.votes - a.votes;
      }

      return a.addedAt - b.addedAt;
    });

  const mobileQueue =
    queueMobileView === "recent"
      ? [...queue].sort((a, b) => b.addedAt - a.addedAt)
      : queueMobileView === "votes"
        ? [...queue].sort((a, b) => (b.votes - a.votes) || (a.addedAt - b.addedAt))
        : queue;

  const myQueuedSongIndex = participantId
    ? queue.findIndex((song) => song.addedById === participantId)
    : -1;

  const playbackDurationSeconds = Math.max(
    0,
    Number(tvPlayback.duration || party.currentSong?.durationSeconds || 0),
  );
  const playbackTimeSeconds = Math.max(
    0,
    Number(isPlaybackController ? tvPlayback.time : remotePlayback.time),
  );
  const currentSongRemainingSeconds = party.currentSong
    ? Math.max(0, playbackDurationSeconds - playbackTimeSeconds)
    : 0;
  const estimatedWaitSeconds =
    myQueuedSongIndex >= 0
      ? Math.round(
          currentSongRemainingSeconds +
            queue
              .slice(0, myQueuedSongIndex)
              .reduce((total, song) => total + Math.max(60, Number(song.durationSeconds || 210)), 0),
        )
      : 0;
  const estimatedWaitMinutes = estimatedWaitSeconds > 0
    ? Math.max(1, Math.round(estimatedWaitSeconds / 60))
    : 0;

  const partyBrainSongs = [
    ...(party.history || []).slice(-12),
    ...(party.currentSong ? [party.currentSong] : []),
    ...queue.slice(0, 6),
  ];

  const styleScores = PARTY_STYLE_RULES.map((style) => ({
    name: style.name,
    score: partyBrainSongs.reduce((total, song) => {
      const source = `${song.title || ""} ${song.artistName || ""} ${(song.featuredArtistNames || []).join(" ")}`.toLowerCase();
      return total + style.keywords.reduce((count, keyword) => count + (source.includes(keyword) ? 1 : 0), 0);
    }, 0),
  })).sort((a, b) => b.score - a.score);

  const partyBrainMood = styleScores[0]?.score > 0
    ? styleScores[0].name
    : party.currentSong
      ? detectPartyStyle(`${party.currentSong.title} ${party.currentSong.artistName || ""}`).name
      : "En attente";
  const partyBrainSecondaryMood = styleScores.find((style) => style.name !== partyBrainMood && style.score > 0)?.name || "Pop festive";
  const detectedSignals = styleScores.reduce((total, style) => total + style.score, 0);
  const moodConfidence = party.currentSong ? Math.min(98, 68 + detectedSignals * 4 + Math.min(12, partyBrainSongs.length)) : 0;

  const totalVisibleVotes = queue.reduce((total, song) => total + Number(song.votes || 0), 0);
  const recentHistoryVotes = (party.history || []).slice(-8).reduce((total, song) => total + Number(song.votes || 0), 0);
  const participationRate = party.participants.length
    ? Math.min(100, Math.round(((new Set(queue.flatMap((song) => [song.addedBy, ...(song.voters || [])]).filter(Boolean))).size / party.participants.length) * 100))
    : 0;
  const partyBrainEnergy = party.currentSong
    ? Math.min(98, Math.max(44, 54 + queue.length * 3 + Math.min(20, totalVisibleVotes * 2) + Math.min(12, party.participants.length)))
    : 0;
  const energyTrend = Math.max(-18, Math.min(18, totalVisibleVotes * 2 - recentHistoryVotes + queue.length));
  const energyLabel = partyBrainEnergy >= 86 ? "Très forte" : partyBrainEnergy >= 70 ? "En montée" : partyBrainEnergy >= 52 ? "Stable" : "À relancer";

  const currentStyle = party.currentSong
    ? detectPartyStyle(`${party.currentSong.title} ${party.currentSong.artistName || ""}`).name
    : partyBrainMood;
  const nextStyle = queue[0]
    ? detectPartyStyle(`${queue[0].title} ${queue[0].artistName || ""}`).name
    : partyBrainMood;
  const nextTransitionScore = transitionScore(currentStyle, nextStyle);
  const transitionMessage = !queue[0]
    ? "Ajoute un titre pour que je prépare la prochaine transition."
    : nextTransitionScore >= 90
      ? `Transition très naturelle vers ${nextStyle}.`
      : nextTransitionScore >= 80
        ? `Bonne passerelle vers ${nextStyle}, garde cette direction.`
        : `Transition plus marquée vers ${nextStyle} : prévois un morceau passerelle.`;

  const partyBrainArtists = Array.from(new Set(
    suggestions
      .map((video) => video.artistName || video.channelTitle || String(video.title || "").split("-")[0]?.trim())
      .filter(Boolean)
  )).slice(0, 3);

  const mixMateAdvice = !party.currentSong
    ? "Lance le premier morceau : j’analyserai les votes, la file et les réactions pour guider la soirée."
    : partyBrainEnergy >= 86
      ? `La soirée est très haute en énergie. Garde encore 2 ou 3 titres en ${partyBrainMood}, puis prépare une transition douce vers ${partyBrainSecondaryMood}.`
      : partyBrainEnergy >= 70
        ? `${partyBrainMood} fonctionne bien. Le prochain titre a ${nextTransitionScore}% de compatibilité avec l’ambiance actuelle.`
        : `L’énergie baisse légèrement. Choisis un morceau connu, plus rythmé, avec une transition proche de ${partyBrainMood}.`;

  const sessionDurationMinutes = party.history?.length
    ? Math.max(1, Math.round((Date.now() - Math.min(...party.history.map((song) => Number(song.addedAt || Date.now())))) / 60000))
    : 0;
  const totalSessionVotes = [...(party.history || []), ...queue].reduce((total, song) => total + Number(song.votes || 0), 0);

  const liveRankingSongs = Array.from(
    new Map(
      [
        ...(party.history || []),
        ...(party.currentSong ? [party.currentSong] : []),
        ...(party.songs || []),
      ].map((song) => [`${song.videoId}-${song.addedAt}`, song] as const),
    ).values(),
  );

  const liveRanking = party.participants
    .map((participant) => {
      const participantName = participant.name.trim().toLowerCase();

      const participantSongs = liveRankingSongs.filter((song) => {
        if (song.addedById && song.addedById === participant.id) return true;
        return String(song.addedBy || "").trim().toLowerCase() === participantName;
      });

      const votesReceived = participantSongs.reduce(
        (total, song) => total + Math.max(0, Number(song.votes || 0)),
        0,
      );

      const votesGiven = liveRankingSongs.reduce((total, song) => {
        const voted = Array.isArray(song.voters)
          ? song.voters.some(
              (voter) =>
                String(voter || "").trim().toLowerCase() === participantName,
            )
          : false;
        return total + (voted ? 1 : 0);
      }, 0);

      const songsAdded = participantSongs.length;
      const partyScore = Math.max(
        0,
        Math.round(votesReceived * 5 + votesGiven * 2 + songsAdded),
      );

      return {
        ...participant,
        votesReceived,
        votesGiven,
        songsAdded,
        partyScore,
      };
    })
    .sort(
      (a, b) =>
        b.partyScore - a.partyScore ||
        b.votesReceived - a.votesReceived ||
        b.votesGiven - a.votesGiven ||
        a.name.localeCompare(b.name, "fr"),
    );

  const liveRankingWithRank = liveRanking.map((entry, index) => ({
    ...entry,
    rank: index + 1,
  }));

  const myLiveRanking =
    liveRankingWithRank.find((entry) => entry.id === participantId) ||
    liveRankingWithRank.find(
      (entry) =>
        entry.name.trim().toLowerCase() === playerName.trim().toLowerCase(),
    ) ||
    null;

  const liveRankingMaxVotesGiven = Math.max(
    0,
    ...liveRankingWithRank.map((entry) => entry.votesGiven),
  );
  const liveRankingMaxVotesReceived = Math.max(
    0,
    ...liveRankingWithRank.map((entry) => entry.votesReceived),
  );
  const liveRankingMaxSongs = Math.max(
    0,
    ...liveRankingWithRank.map((entry) => entry.songsAdded),
  );

  function isUsableDisplayedArtistName(value: unknown) {
    const artist = String(value || "").trim();
    const normalized = artist
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();

    if (!normalized) return false;
    const compact = normalized.replace(/\s+/g, "");
    if (compact.length <= 2) return false;
    if (/^(da|art|unknown|inconnu|artisteinconnu|unknownartist)$/i.test(compact)) return false;
    if (/^(music|musique|official|officiel|topic|audio|video|lyrics?|records?|recordings?|channel|youtube)$/i.test(compact)) return false;
    return true;
  }

  function isCompilationLikeDisplayedResult(video: any) {
    const text = `${video?.rawTitle || ""} ${video?.title || ""}`
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/\s+/g, " ")
      .trim();
    const duration = Number(video?.durationSeconds || 0);

    if (/\btop\s*\d{1,3}\b/i.test(text)) return true;
    if (/\btop\s+(?:hits?|musiques?|chansons?|songs?|tracks?|france|annees?|80s|90s|2000s?)\b/i.test(text)) return true;
    if (/\b(?:playlist|compilation|megamix|non stop|non-stop|dj set)\b/i.test(text)) return true;
    if (/\b\d{2,3}\s+(?:hits?|chansons?|musiques?|titres?|songs?|tracks?)\b/i.test(text)) return true;
    if (duration >= 12 * 60 && /\b(?:mix|hits?|musiques?|chansons?)\b/i.test(text)) return true;
    return false;
  }

  const mobileTabs = ["playback", "add", "queue", "ranking", "profile"] as const;

  function normalizeKaraokeText(value: unknown) {
    return String(value || "")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .replace(/[’'`´]/g, "'")
      .replace(/[‐‑‒–—]/g, "-")
      .replace(/\s+/g, " ")
      .trim();
  }

  function karaokeArtistFolderKey(value: unknown) {
    return normalizeKaraokeText(value)
      .toLowerCase()
      .replace(/&/g, " et ")
      .replace(/[’'`´]/g, "")
      .replace(/[^a-z0-9]+/g, "")
      .trim();
  }

  function karaokeArtistDisplayScore(value: string) {
    let score = 0;
    const normalized = String(value || "").trim();

    // Préfère l'écriture la plus naturelle/officielle pour le nom du dossier.
    if (/[’']/.test(normalized)) score += 6;
    if (/[.\-]/.test(normalized)) score += 2;
    if (/[À-ÿ]/.test(normalized)) score += 3;
    if (/[A-Z]/.test(normalized) && /[a-z]/.test(normalized)) score += 2;
    if (normalized === normalized.toUpperCase() && normalized.length > 4) score -= 1;

    return score;
  }

  function cleanKaraokeSongTitle(value: unknown) {
    return String(value || "")
      .replace(/\s*[\[(](?:official(?:\s+video|\s+audio)?|clip\s+officiel|audio\s+officiel|lyrics?|paroles|karaok[eé]|visuali[sz]er|hd|4k)[^\])]*[\])]\s*/gi, " ")
      .replace(/\s*-\s*(?:official(?:\s+video|\s+audio)?|clip\s+officiel|audio\s+officiel|lyrics?|paroles|karaok[eé]|visuali[sz]er)\s*$/gi, "")
      .replace(/\s+/g, " ")
      .trim();
  }

  function karaokeSongIdentity(song: KaraokeCatalogSong) {
    const title = normalizeKaraokeText(
      cleanKaraokeSongTitle(song.matchedTrackName || song.title || song.rawTitle || "")
    )
      .toLowerCase()
      .replace(/&/g, " et ")
      .replace(/[’'`´]/g, "")
      .replace(/[^a-z0-9]+/g, "");

    return title || String(song.videoId || "");
  }

  function karaokeSongQualityScore(song: KaraokeCatalogSong) {
    let score = 0;
    if (song.lrclibId) score += 10;
    if (song.matchedTrackName) score += 5;
    if (song.matchedArtistName) score += 4;
    if (song.matchedAlbumName) score += 3;
    if (song.thumbnail) score += 2;
    if (song.durationSeconds) score += 1;
    return score;
  }

  const karaokeArtistGroups = Array.from(
    (karaokeCatalog?.items || []).reduce<
      Map<
        string,
        {
          artist: string;
          variants: Set<string>;
          songs: Map<string, KaraokeCatalogSong>;
        }
      >
    >((groups, song) => {
      // artistName est déjà résolu/nettoyé côté API.
      // matchedArtistName reste une donnée de diagnostic LRCLIB et ne doit
      // surtout pas réécraser l'artiste corrigé (ex. 7clouds).
      const rawArtist =
        String(song.artistName || song.matchedArtistName || "Artiste inconnu").trim() ||
        "Artiste inconnu";

      const key = karaokeArtistFolderKey(rawArtist) || "artisteinconnu";
      const songKey = karaokeSongIdentity(song);

      let group = groups.get(key);

      if (!group) {
        group = {
          artist: rawArtist,
          variants: new Set([rawArtist]),
          songs: new Map(),
        };
        groups.set(key, group);
      } else {
        group.variants.add(rawArtist);

        if (
          karaokeArtistDisplayScore(rawArtist) >
          karaokeArtistDisplayScore(group.artist)
        ) {
          group.artist = rawArtist;
        }
      }

      const existingSong = group.songs.get(songKey);
      if (
        !existingSong ||
        karaokeSongQualityScore(song) > karaokeSongQualityScore(existingSong)
      ) {
        group.songs.set(songKey, {
          ...song,
          title: cleanKaraokeSongTitle(song.title || song.matchedTrackName || song.rawTitle),
        });
      }

      return groups;
    }, new Map()).values()
  )
    .map((group) => ({
      artist: group.artist,
      variants: Array.from(group.variants).sort((a, b) =>
        a.localeCompare(b, "fr", { sensitivity: "base" })
      ),
      songs: Array.from(group.songs.values()).sort((a, b) =>
        cleanKaraokeSongTitle(a.title).localeCompare(
          cleanKaraokeSongTitle(b.title),
          "fr",
          { sensitivity: "base", numeric: true }
        )
      ),
    }))
    .sort((a, b) =>
      a.artist.localeCompare(b.artist, "fr", {
        sensitivity: "base",
        numeric: true,
      })
    );

  const karaokeUsedLetters = new Set(
    karaokeArtistGroups.map((group) => {
      const first = normalizeKaraokeText(group.artist).charAt(0).toUpperCase();
      return /[A-Z]/.test(first) ? first : "#";
    })
  );

  // Affiche toujours A → Z pour que la bibliothèque reste stable visuellement,
  // même lorsqu'une lettre n'a momentanément aucun artiste.
  const karaokeAvailableLetters = [
    ..."ABCDEFGHIJKLMNOPQRSTUVWXYZ".split(""),
    ...(karaokeUsedLetters.has("#") ? ["#"] : []),
  ];

  const visibleKaraokeArtistGroups =
    karaokeLetterFilter === "ALL"
      ? karaokeArtistGroups
      : karaokeArtistGroups.filter((group) => {
          const first = normalizeKaraokeText(group.artist).charAt(0).toUpperCase();
          const bucket = /[A-Z]/.test(first) ? first : "#";
          return bucket === karaokeLetterFilter;
        });

  const karaokeUniqueSongCount = karaokeArtistGroups.reduce(
    (total, group) => total + group.songs.length,
    0
  );


  function switchMobileTab(
    nextTab:
      | typeof mobileTabs[number]
      | "karaoke"
      | "guests"
  ) {
    if (!KARAOKE_ENABLED && nextTab === "karaoke") return;
    setActiveMobileTab(
      nextTab as
        | "playback"
        | "add"
        | "karaoke"
        | "queue"
        | "ranking"
        | "guests"
        | "profile",
    );

    if (nextTab === "karaoke" && !karaokeCatalog && !karaokeCatalogLoading) {
      setKaraokeDebouncedSearch("");
      void loadKaraokeCatalog("");
    }

    if (typeof navigator !== "undefined" && "vibrate" in navigator) navigator.vibrate?.(8);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function openProfileFromParty() {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 767px)").matches) {
      switchMobileTab("profile");
      return;
    }

    setProfileOverlayOpen(true);
  }

  function handleMobileTouchStart(_event: React.TouchEvent<HTMLElement>) {
    if (activeMobileTab === "karaoke") {
      setKaraokeUserInteracting(true);
    }

    // V5.4 : aucun changement d'onglet au swipe.
    // Tous les gestes horizontaux restent réservés aux carrousels,
    // menus déroulants et autres zones interactives.
  }

  function handleMobileTouchEnd(_event: React.TouchEvent<HTMLElement>) {
    if (activeMobileTab === "karaoke") {
      window.setTimeout(() => setKaraokeUserInteracting(false), 220);
    }

    // Les onglets mobiles se changent uniquement via la barre de navigation du bas.
  }

  function toggleKaraokeArtistFolder(artistKey: string) {
    setKaraokeOpenArtists((current) => {
      const next = new Set(current);
      if (next.has(artistKey)) next.delete(artistKey);
      else next.add(artistKey);
      return next;
    });
  }

  function renderKaraokeArtistFolders() {
    if (karaokeCatalogError) {
      return (
        <div className="mt-4 rounded-2xl border border-red-300/15 bg-red-500/[0.07] p-4 text-sm font-bold text-red-100">
          {karaokeCatalogError}
        </div>
      );
    }

    if (karaokeCatalogLoading && !karaokeCatalog) {
      return (
        <div className="mt-5 grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {[0, 1, 2, 3, 4, 5].map((item) => (
            <div
              key={item}
              className="h-28 animate-pulse rounded-[24px] border border-white/[0.06] bg-white/[0.035]"
            />
          ))}
        </div>
      );
    }

    if (!karaokeArtistGroups.length) {
      return (
        <div className="mt-5 rounded-[24px] border border-dashed border-fuchsia-300/15 bg-black/20 px-5 py-12 text-center">
          <Mic2 className="mx-auto h-8 w-8 text-fuchsia-300/60" />
          <p className="mt-3 font-black">
            {karaokeCatalogSearch.trim()
              ? "Aucun résultat Karaoké pour cette recherche."
              : "Aucun morceau Karaoké validé pour le moment."}
          </p>
          <p className="mt-1 text-sm text-white/35">
            Le catalogue se remplit automatiquement grâce aux audits LRCLIB.
          </p>
        </div>
      );
    }

    return (
      <div className="mt-5 w-full min-w-0 max-w-full overflow-x-hidden">
        <div className="w-full min-w-0 max-w-full overflow-hidden rounded-[24px] border border-white/[0.07] bg-black/20 p-3 sm:p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p className="text-[10px] font-black uppercase tracking-[0.18em] text-fuchsia-300">
                Bibliothèque Karaoké V2
              </p>
              <p className="mt-1 text-sm font-black text-white">
                {karaokeArtistGroups.length} artiste{karaokeArtistGroups.length > 1 ? "s" : ""} ·{" "}
                {karaokeUniqueSongCount} morceau{karaokeUniqueSongCount > 1 ? "x" : ""} unique{karaokeUniqueSongCount > 1 ? "s" : ""}
              </p>
              <p className="mt-1 text-xs font-semibold text-white/30">
                Doublons regroupés automatiquement · titres triés de A à Z
              </p>
            </div>

            {karaokeCatalogSearch.trim() ? (
              <span className="rounded-full border border-cyan-300/15 bg-cyan-500/[0.08] px-3 py-1.5 text-[10px] font-black text-cyan-100">
                Recherche active
              </span>
            ) : null}
          </div>

          <div
            data-mixparty-horizontal-scroll="true"
            onTouchStart={(event) => event.stopPropagation()}
            onTouchEnd={(event) => event.stopPropagation()}
            className="mt-4 flex w-full min-w-0 max-w-full touch-pan-x gap-1.5 overflow-x-auto overscroll-x-contain pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <button
              type="button"
              onClick={() => {
                setKaraokeLetterFilter("ALL");
                setKaraokeOpenArtists(new Set());
              }}
              className={`shrink-0 rounded-xl border px-3 py-2 text-[11px] font-black transition ${
                karaokeLetterFilter === "ALL"
                  ? "border-fuchsia-300/30 bg-fuchsia-500/20 text-fuchsia-100"
                  : "border-white/10 bg-white/[0.04] text-white/45 hover:text-white/80"
              }`}
            >
              Tous
            </button>

            {karaokeAvailableLetters.map((letter) => (
              <button
                key={letter}
                type="button"
                disabled={!karaokeUsedLetters.has(letter)}
                onClick={() => {
                  setKaraokeLetterFilter(letter);
                  setKaraokeOpenArtists(new Set());
                }}
                className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border text-[11px] font-black transition ${
                  karaokeLetterFilter === letter
                    ? "border-fuchsia-300/30 bg-fuchsia-500/20 text-fuchsia-100"
                    : karaokeUsedLetters.has(letter)
                      ? "border-white/10 bg-white/[0.04] text-white/45 hover:text-white/80"
                      : "cursor-default border-white/[0.04] bg-white/[0.015] text-white/10"
                }`}
              >
                {letter}
              </button>
            ))}
          </div>
        </div>

        {!visibleKaraokeArtistGroups.length ? (
          <div className="mt-4 rounded-[22px] border border-dashed border-white/10 bg-black/15 px-5 py-8 text-center text-sm font-bold text-white/35">
            Aucun artiste dans cette lettre.
          </div>
        ) : (
          <div className="mt-4 w-full min-w-0 max-w-full space-y-3 overflow-x-hidden md:max-h-[760px] md:overflow-y-auto md:pr-1">
            {visibleKaraokeArtistGroups.map((group) => {
              const artist = group.artist;
              const artistSongs = group.songs;
              const mergedVariantCount = group.variants.length;

              return (
                <div
                  key={karaokeArtistFolderKey(artist)}
                  data-karaoke-artist-folder="true"
                  className={`group w-full min-w-0 max-w-full overflow-hidden rounded-[24px] border bg-gradient-to-br from-white/[0.04] to-black/20 shadow-[0_14px_40px_rgba(0,0,0,.14)] ${
                    karaokeOpenArtists.has(karaokeArtistFolderKey(artist))
                      ? "border-fuchsia-300/20 bg-fuchsia-500/[0.035]"
                      : "border-white/[0.07]"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => toggleKaraokeArtistFolder(karaokeArtistFolderKey(artist))}
                    className="flex w-full min-w-0 max-w-full cursor-pointer items-center gap-3 overflow-hidden px-3 py-3.5 text-left sm:px-4 sm:py-4"
                  >
                    <div className="grid h-12 w-12 shrink-0 place-items-center rounded-[17px] border border-fuchsia-300/15 bg-gradient-to-br from-fuchsia-500/15 via-purple-500/10 to-cyan-500/[0.06] text-lg font-black text-fuchsia-100">
                      {normalizeKaraokeText(artist).charAt(0).toUpperCase() || "?"}
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex min-w-0 max-w-full flex-wrap items-center gap-2 overflow-hidden">
                        <p className="truncate text-[15px] font-black text-white sm:text-base">
                          {artist}
                        </p>

                        {mergedVariantCount > 1 ? (
                          <span
                            className="hidden shrink-0 rounded-full border border-emerald-300/15 bg-emerald-500/[0.08] px-2 py-1 text-[8px] font-black uppercase tracking-[0.08em] text-emerald-200 sm:inline-flex"
                            title={`Variantes fusionnées : ${group.variants.join(", ")}`}
                          >
                            {mergedVariantCount} variantes fusionnées
                          </span>
                        ) : null}
                      </div>

                      <p className="mt-1 text-xs font-bold text-white/32">
                        {artistSongs.length} titre{artistSongs.length > 1 ? "s" : ""} unique{artistSongs.length > 1 ? "s" : ""}
                      </p>
                    </div>

                    <span className={`grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.05] text-lg font-black text-fuchsia-200 transition duration-300 ${
                      karaokeOpenArtists.has(karaokeArtistFolderKey(artist)) ? "rotate-45" : ""
                    }`}>
                      +
                    </span>
                  </button>

                  {karaokeOpenArtists.has(karaokeArtistFolderKey(artist)) ? (
                    <div className="w-full min-w-0 max-w-full overflow-hidden border-t border-white/[0.06] bg-black/15 p-2.5 sm:p-3">
                      <div className="grid w-full min-w-0 max-w-full grid-cols-1 gap-2.5 lg:grid-cols-2">
                        {artistSongs.map((song) => {
                        const alreadyInPlaylist =
                          party?.currentSong?.videoId === song.videoId ||
                          (party?.songs || []).some(
                            (queuedSong) =>
                              !queuedSong.played && queuedSong.videoId === song.videoId
                          );

                        return (
                          <article
                            key={`${karaokeSongIdentity(song)}-${song.videoId}`}
                            className={`flex w-full min-w-0 max-w-full items-center gap-3 overflow-hidden rounded-[18px] border p-2.5 transition ${
                              alreadyInPlaylist
                                ? "border-white/[0.05] bg-white/[0.025] opacity-65"
                                : "border-white/[0.07] bg-white/[0.025] hover:border-fuchsia-300/15 hover:bg-fuchsia-500/[0.035]"
                            }`}
                          >
                            <div className="relative h-16 w-16 shrink-0 overflow-hidden rounded-[14px] bg-white/[0.04] sm:h-[72px] sm:w-[72px]">
                              <img
                                src={song.thumbnail || MIXPARTY_DEFAULT_COVER}
                                alt={song.title}
                                className="h-full w-full object-cover"
                              />
                              <div className="absolute bottom-1 left-1 rounded-full border border-emerald-300/20 bg-emerald-950/90 px-1.5 py-0.5 text-[7px] font-black uppercase tracking-[0.06em] text-emerald-200">
                                Synchro
                              </div>
                            </div>

                            <div className="min-w-0 flex-1">
                              <p className="line-clamp-2 max-w-full break-words text-sm font-black leading-snug text-white [overflow-wrap:anywhere]">
                                {cleanKaraokeSongTitle(song.title)}
                              </p>

                              <div className="mt-1 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[9px] font-bold text-white/28">
                                {song.matchedAlbumName ? (
                                  <span className="max-w-full truncate">{song.matchedAlbumName}</span>
                                ) : null}
                                {song.durationSeconds ? (
                                  <span>
                                    {Math.floor(song.durationSeconds / 60)}:
                                    {String(song.durationSeconds % 60).padStart(2, "0")}
                                  </span>
                                ) : null}
                              </div>

                              <button
                                type="button"
                                onClick={() => addKaraokeCatalogSong(song)}
                                disabled={alreadyInPlaylist || addingVideoId === song.videoId}
                                className={`mt-2 inline-flex min-h-9 max-w-full items-center justify-center gap-1.5 rounded-xl px-3 py-2 text-[10px] font-black transition ${
                                  alreadyInPlaylist
                                    ? "cursor-not-allowed border border-white/[0.08] bg-white/[0.05] text-white/35"
                                    : "border border-fuchsia-300/15 bg-gradient-to-r from-fuchsia-600/80 to-purple-600/80 text-white hover:brightness-110 disabled:opacity-50"
                                }`}
                              >
                                {alreadyInPlaylist ? (
                                  <Check className="h-3.5 w-3.5" />
                                ) : (
                                  <Plus className="h-3.5 w-3.5" />
                                )}

                                {alreadyInPlaylist
                                  ? "Déjà dans la file"
                                  : addingVideoId === song.videoId
                                    ? "Ajout…"
                                    : "Ajouter"}
                              </button>
                            </div>
                          </article>
                        );
                        })}
                      </div>
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>
        )}

        {karaokeCatalog ? (
          <div className="mt-4 flex flex-col items-center gap-3 rounded-[20px] border border-white/[0.06] bg-black/15 p-3 text-center">
            <p className="text-[11px] font-bold text-white/38">
              {karaokeCatalog.items.length} morceau{karaokeCatalog.items.length > 1 ? "x" : ""} chargé{karaokeCatalog.items.length > 1 ? "s" : ""}
              {karaokeCatalog.matched > karaokeCatalog.items.length
                ? ` sur ${karaokeCatalog.matched}`
                : ""}
            </p>

            {karaokeHasMore ? (
              <div className="w-full max-w-sm">
                <div className="h-1.5 overflow-hidden rounded-full bg-white/[0.07]">
                  <div
                    className="h-full rounded-full bg-gradient-to-r from-fuchsia-500 via-purple-500 to-cyan-400 transition-[width] duration-300"
                    style={{
                      width: `${
                        karaokeCatalog.matched > 0
                          ? Math.min(
                              100,
                              (karaokeCatalog.items.length / karaokeCatalog.matched) * 100
                            )
                          : 0
                      }%`,
                    }}
                  />
                </div>
                <p className="mt-2 text-[10px] font-black text-fuchsia-200/65">
                  {karaokeLoadingMore
                    ? "Chargement du catalogue en arrière-plan…"
                    : "La suite se charge automatiquement…"}
                </p>
              </div>
            ) : (
              <span className="rounded-full border border-emerald-300/15 bg-emerald-500/[0.08] px-3 py-1.5 text-[10px] font-black text-emerald-200">
                Catalogue complet chargé
              </span>
            )}
          </div>
        ) : null}
      </div>
    );
  }


  return (
    <main
      className={`v54-mobile-app relative isolate min-h-screen w-full max-w-full overflow-x-hidden bg-[#070711] font-[family:var(--font-geist-sans)] text-white ${activeMobileTab === "karaoke" ? "v54-karaoke-mobile-active" : ""}`}
      onTouchStart={handleMobileTouchStart}
      onTouchEnd={handleMobileTouchEnd}
    >

      {KARAOKE_ENABLED && karaokeScreenOpen ? (
        <div className="fixed inset-0 z-[9999] flex min-h-[100dvh] flex-col bg-[#070711]">
          <div className="flex shrink-0 items-center justify-between border-b border-white/10 bg-[#0b0914]/95 px-3 pb-3 pt-[max(.75rem,env(safe-area-inset-top))] backdrop-blur-xl">
            <div className="min-w-0">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-fuchsia-300">Mode Karaoké</p>
              <p className="truncate text-sm font-black text-white">Soirée {party.code}</p>
            </div>
            <button
              type="button"
              onClick={() => setKaraokeScreenOpen(false)}
              className="rounded-xl border border-white/10 bg-white/[0.07] px-3 py-2 text-xs font-black text-white transition active:scale-[.98]"
            >
              {tvModeActive ? "📺 Retour au mode TV" : "← Retour à la soirée"}
            </button>
          </div>
          <iframe
            src={`/party/${encodeURIComponent(code)}/karaoke`}
            title="Écran Karaoké MixParty"
            className="min-h-0 w-full flex-1 border-0 bg-[#070711]"
            allow="autoplay; fullscreen"
          />
        </div>
      ) : null}

      {profileOverlayOpen ? (
        <div className="fixed inset-0 z-[9998] hidden bg-[#05030c]/92 backdrop-blur-2xl md:flex md:flex-col">
          <div className="flex shrink-0 items-center justify-between gap-4 border-b border-white/10 bg-[#0b0914]/95 px-5 py-3 lg:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <img src="/branding/icon.png" alt="" className="h-10 w-10 object-contain" />
              <div className="min-w-0">
                <p className="text-[9px] font-black uppercase tracking-[0.2em] text-fuchsia-300">
                  MixParty
                </p>
                <p className="truncate font-[family:var(--font-exo-2)] text-lg font-black">
                  Mon profil
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setProfileOverlayOpen(false)}
              className="rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-2.5 text-sm font-black text-white/70 transition hover:bg-white/[0.10]"
            >
              ← Retour à la soirée
            </button>
          </div>

          <iframe
            src="/profile?embedded=1"
            title="Mon profil MixParty"
            className="min-h-0 w-full flex-1 border-0 bg-[#070711]"
          />
        </div>
      ) : null}

      {/* =========================================================
          MOBILE DJ PANEL — bottom sheet premium
          Réutilise toutes les fonctions DJ existantes.
         ========================================================= */}
      {mobileDjPanelOpen && isPartyCreator ? (
        <div className="fixed inset-0 z-[10040] flex items-end bg-black/72 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] md:hidden">
          <button
            type="button"
            aria-label="Fermer le mode DJ"
            className="absolute inset-0 cursor-default"
            onClick={() => setMobileDjPanelOpen(false)}
          />

          <section className="relative z-10 w-full overflow-hidden rounded-[30px] border border-white/[0.10] bg-[radial-gradient(circle_at_100%_0%,rgba(249,115,22,.12),transparent_34%),radial-gradient(circle_at_0%_0%,rgba(124,58,237,.14),transparent_38%),linear-gradient(160deg,rgba(18,13,29,.99),rgba(7,7,14,.995))] p-4 shadow-[0_-20px_70px_rgba(0,0,0,.48)]">
            <div className="mx-auto mb-3 h-1.5 w-12 rounded-full bg-white/15" />

            <div className="flex items-center gap-3">
              <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] border border-orange-300/20 bg-orange-500/[0.10] text-orange-300">
                <Headphones className="h-5 w-5" />
              </span>

              <div className="min-w-0 flex-1">
                <p className="text-[8px] font-black uppercase tracking-[.16em] text-orange-300">
                  Organisateur
                </p>
                <h2 className="font-[family:var(--font-exo-2)] text-lg font-black text-white">
                  Mode DJ
                </h2>
              </div>

              <button
                type="button"
                onClick={() => setMobileDjPanelOpen(false)}
                className="grid h-9 w-9 place-items-center rounded-full border border-white/[0.08] bg-white/[0.035] text-lg font-light text-white/45"
              >
                ×
              </button>
            </div>

            {/* Activer / désactiver mode DJ */}
            <button
              type="button"
              onClick={djModeActive ? deactivateDjMode : activateDjMode}
              disabled={!djModeActive && !isPlaybackController}
              className={`mt-4 flex w-full items-center gap-3 rounded-[20px] border px-3.5 py-3.5 text-left ${
                djModeActive
                  ? "border-emerald-300/20 bg-emerald-500/[0.10]"
                  : "border-white/[0.08] bg-white/[0.035]"
              } disabled:opacity-40`}
            >
              <span className={`grid h-10 w-10 shrink-0 place-items-center rounded-[14px] ${
                djModeActive
                  ? "bg-emerald-500/[0.12] text-emerald-300"
                  : "bg-orange-500/[0.10] text-orange-300"
              }`}>
                <Headphones className="h-5 w-5" />
              </span>

              <span className="min-w-0 flex-1">
                <strong className="block text-sm font-black text-white">
                  {djModeActive ? "Mode DJ activé" : "Activer le mode DJ"}
                </strong>
                <span className="mt-0.5 block text-[10px] leading-4 text-white/38">
                  Garde l’écran actif pendant la soirée.
                </span>
              </span>

              <span className={`relative h-7 w-12 shrink-0 rounded-full border ${
                djModeActive
                  ? "border-emerald-300/25 bg-emerald-500/25"
                  : "border-white/10 bg-white/[0.06]"
              }`}>
                <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow ${
                  djModeActive ? "left-6" : "left-1"
                }`} />
              </span>
            </button>

            {/* Cast */}
            <div className="mt-3 grid grid-cols-2 gap-2">
              {!castConnected ? (
                <button
                  type="button"
                  onClick={() => void startMixPartyCast("tv")}
                  disabled={!castSdkReady || castConnecting}
                  className="flex min-h-[78px] flex-col items-start justify-between rounded-[20px] border border-cyan-300/[0.16] bg-cyan-500/[0.07] p-3 text-left disabled:opacity-35"
                >
                  <Cast className={`h-5 w-5 text-cyan-300 ${castConnecting ? "animate-pulse" : ""}`} />
                  <span>
                    <strong className="block text-[11px] font-black text-white">
                      {castConnecting ? "Connexion…" : "Caster sur TV"}
                    </strong>
                    <span className="mt-0.5 block text-[8px] text-white/34">
                      {castAvailable ? "Choisir un écran" : castStateLabel}
                    </span>
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => void stopMixPartyCast()}
                  className="flex min-h-[78px] flex-col items-start justify-between rounded-[20px] border border-emerald-300/[0.16] bg-emerald-500/[0.07] p-3 text-left"
                >
                  <Cast className="h-5 w-5 text-emerald-300" />
                  <span>
                    <strong className="block text-[11px] font-black text-white">
                      {castDeviceName || "TV"} connectée
                    </strong>
                    <span className="mt-0.5 block text-[8px] text-emerald-200/55">
                      Appuie pour déconnecter
                    </span>
                  </span>
                </button>
              )}

              {/* Mode TV volontairement non lançable sur téléphone */}
              <div className="flex min-h-[78px] flex-col items-start justify-between rounded-[20px] border border-purple-300/[0.10] bg-purple-500/[0.045] p-3 opacity-70">
                <Expand className="h-5 w-5 text-purple-300" />
                <span>
                  <strong className="block text-[11px] font-black text-white">
                    Mode TV
                  </strong>
                  <span className="mt-0.5 block text-[8px] leading-3 text-white/34">
                    Disponible sur TV / ordinateur
                  </span>
                </span>
              </div>
            </div>

            {/* PartyBrain relay */}
            <button
              type="button"
              onClick={togglePartyBrainAutoRelay}
              disabled={!isPlaybackController || partyBrainRelayUpdating}
              className="mt-3 flex w-full items-center gap-3 rounded-[20px] border border-cyan-300/[0.12] bg-[linear-gradient(135deg,rgba(6,182,212,.07),rgba(124,58,237,.055))] px-3.5 py-3.5 text-left disabled:opacity-40"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-cyan-500/[0.10] text-cyan-300">
                <Bot className="h-5 w-5" />
              </span>

              <span className="min-w-0 flex-1">
                <strong className="block text-[11px] font-black text-white">
                  Relais PartyBrain
                </strong>
                <span className="mt-0.5 block text-[8px] leading-3 text-white/34">
                  Prend le relais lorsque la file est vide.
                </span>
              </span>

              <span className={`relative h-7 w-12 shrink-0 rounded-full border ${
                party?.partyBrainAutoRelayEnabled
                  ? "border-emerald-300/25 bg-emerald-500/25"
                  : "border-white/10 bg-white/[0.06]"
              }`}>
                <span className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow ${
                  party?.partyBrainAutoRelayEnabled ? "left-6" : "left-1"
                }`} />
              </span>
            </button>

            {/* Infos rapides */}
            <div className="mt-3 flex flex-wrap gap-2">
              <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1.5 text-[8px] font-black ${
                networkOnline
                  ? "border-emerald-300/15 bg-emerald-500/[0.07] text-emerald-300"
                  : "border-red-300/15 bg-red-500/[0.07] text-red-300"
              }`}>
                {networkOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                {networkOnline ? "Connecté" : "Hors ligne"}
              </span>

              <span className="inline-flex items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1.5 text-[8px] font-black text-white/45">
                <Battery className="h-3 w-3" />
                {batteryLevel === null ? "Batterie —" : `${batteryLevel} %`}
              </span>

              {djModeActive ? (
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-500/[0.07] px-2.5 py-1.5 text-[8px] font-black text-emerald-300">
                  <Sparkles className="h-3 w-3" />
                  {wakeLockActive ? "Écran maintenu" : "Mode DJ actif"}
                </span>
              ) : null}
            </div>

            {/* Terminer */}
            <button
              type="button"
              onClick={() => {
                setMobileDjPanelOpen(false);
                setEndPartyConfirmOpen(true);
              }}
              disabled={endingParty}
              className="mt-4 flex w-full items-center gap-3 rounded-[20px] border border-red-300/[0.16] bg-red-500/[0.07] px-3.5 py-3.5 text-left disabled:opacity-50"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[14px] bg-red-500/[0.10] text-red-300">
                <DoorClosed className="h-5 w-5" />
              </span>

              <span className="min-w-0 flex-1">
                <strong className="block text-[11px] font-black text-red-100">
                  Terminer la soirée
                </strong>
                <span className="mt-0.5 block text-[8px] leading-3 text-red-100/35">
                  Fige les résultats et génère le classement final.
                </span>
              </span>
            </button>
          </section>
        </div>
      ) : null}

      {queueActionNotice ? (
        <div
          className="pointer-events-none fixed left-1/2 top-[calc(env(safe-area-inset-top)+14px)] z-[10040] w-[calc(100%-24px)] max-w-sm -translate-x-1/2 md:hidden"
          role="status"
          aria-live="polite"
        >
          <div className="rounded-[18px] border border-white/[0.10] bg-[#0d0917]/95 px-4 py-3 text-center text-[11px] font-black text-white shadow-[0_18px_55px_rgba(0,0,0,.55)] backdrop-blur-xl">
            {queueActionNotice}
          </div>
        </div>
      ) : null}

      {pendingMobileRemoval ? (
        <div className="fixed inset-0 z-[10030] grid place-items-center bg-[#05030c]/72 px-4 backdrop-blur-md md:hidden">
          <div className="w-full max-w-sm rounded-[26px] border border-white/[0.10] bg-[#0b0813]/98 p-5 shadow-[0_30px_90px_rgba(0,0,0,.62)]">
            <div className="grid h-12 w-12 place-items-center rounded-2xl border border-rose-300/15 bg-rose-500/10 text-rose-200">
              <Trash2 className="h-5 w-5" />
            </div>
            <p className="mt-4 text-[10px] font-black uppercase tracking-[.18em] text-rose-300">
              File d’attente
            </p>
            <h2 className="mt-2 text-lg font-black text-white">
              Supprimer cette musique ?
            </h2>
            <p className="mt-2 line-clamp-2 text-sm leading-5 text-white/50">
              « {pendingMobileRemoval.song.title} » sera retirée de la file. La musique en cours continuera de jouer.
            </p>

            <div className="mt-5 grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setPendingMobileRemoval(null)}
                disabled={removingQueuedSong}
                className="min-h-12 rounded-2xl border border-white/10 bg-white/[0.04] px-3 text-sm font-black text-white/60 disabled:opacity-50"
              >
                Annuler
              </button>
              <button
                type="button"
                onClick={() => void performRemoveSong(pendingMobileRemoval.index, pendingMobileRemoval.song)}
                disabled={removingQueuedSong}
                className="min-h-12 rounded-2xl border border-rose-300/20 bg-rose-500/80 px-3 text-sm font-black text-white shadow-[0_12px_32px_rgba(244,63,94,.18)] disabled:cursor-wait disabled:opacity-60"
              >
                {removingQueuedSong ? "Suppression…" : "Supprimer"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {endPartyConfirmOpen ? (
        <div className="fixed inset-0 z-[10020] grid place-items-center bg-[#05030c]/88 px-4 backdrop-blur-xl">
          <div className="relative w-full max-w-lg overflow-hidden rounded-[30px] border border-rose-300/20 bg-[#0b0813]/98 p-5 shadow-[0_35px_120px_rgba(0,0,0,.65),0_0_70px_rgba(244,63,94,.12)] sm:p-7">
            <div className="pointer-events-none absolute -right-16 -top-16 h-44 w-44 rounded-full bg-fuchsia-500/15 blur-[55px]" />
            <div className="pointer-events-none absolute -bottom-20 -left-16 h-44 w-44 rounded-full bg-orange-500/10 blur-[60px]" />

            <div className="relative">
              <span className="grid h-14 w-14 place-items-center rounded-2xl border border-rose-300/20 bg-rose-500/10 text-rose-200">
                <Crown className="h-7 w-7" />
              </span>

              <p className="mt-5 text-[10px] font-black uppercase tracking-[.2em] text-rose-300">
                Fin de soirée
              </p>
              <h2 className="mt-2 font-[family:var(--font-exo-2)] text-2xl font-black sm:text-3xl">
                Générer le classement final ?
              </h2>
              <p className="mt-3 text-sm leading-6 text-white/45">
                La soirée {party?.code || code} sera clôturée. Les votes, podiums,
                PartyScore et statistiques seront figés et le récap sera ajouté à
                l’historique des comptes présents.
              </p>

              <div className="mt-5 rounded-2xl border border-white/[0.07] bg-black/20 p-4">
                <div className="grid grid-cols-3 gap-3 text-center">
                  <div>
                    <p className="font-[family:var(--font-exo-2)] text-xl font-black text-white">
                      {party?.participants?.length || 0}
                    </p>
                    <p className="mt-1 text-[8px] font-black uppercase tracking-[.12em] text-white/30">
                      Présents
                    </p>
                  </div>
                  <div>
                    <p className="font-[family:var(--font-exo-2)] text-xl font-black text-fuchsia-200">
                      {(party?.songs || []).reduce((sum, song) => sum + Math.max(0, Number(song.votes || 0)), 0)}
                    </p>
                    <p className="mt-1 text-[8px] font-black uppercase tracking-[.12em] text-white/30">
                      Votes
                    </p>
                  </div>
                  <div>
                    <p className="font-[family:var(--font-exo-2)] text-xl font-black text-orange-200">
                      {(party?.songs || []).filter((song) => song.played).length}
                    </p>
                    <p className="mt-1 text-[8px] font-black uppercase tracking-[.12em] text-white/30">
                      Joués
                    </p>
                  </div>
                </div>
              </div>

              <div className="mt-6 grid gap-2 sm:grid-cols-2">
                <button
                  type="button"
                  onClick={() => setEndPartyConfirmOpen(false)}
                  disabled={endingParty}
                  className="min-h-12 rounded-2xl border border-white/10 bg-white/[0.04] px-4 text-sm font-black text-white/60 transition hover:bg-white/[0.08] disabled:opacity-50"
                >
                  Continuer la soirée
                </button>
                <button
                  type="button"
                  onClick={() => void endParty()}
                  disabled={endingParty}
                  className="min-h-12 rounded-2xl border border-rose-300/20 bg-gradient-to-r from-rose-500/80 via-fuchsia-500/80 to-orange-500/80 px-4 text-sm font-black text-white shadow-[0_14px_40px_rgba(244,63,94,.18)] transition hover:-translate-y-0.5 disabled:cursor-wait disabled:opacity-60"
                >
                  {endingParty ? "Génération…" : "Terminer & voir le classement"}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      <MixPartyBackground />

      <div className="pointer-events-none fixed inset-0 z-[1] bg-[linear-gradient(to_bottom,rgba(7,7,17,.03),rgba(7,7,17,.14)_54%,rgba(7,7,17,.32))]" />

      <div className="v54-mobile-content relative z-10 mx-auto w-full min-w-0 max-w-[1600px] overflow-x-hidden px-4 py-4 pb-28 sm:px-6 sm:py-5 md:pb-5 lg:px-8 xl:px-10">

        <header className="v54-mobile-header mb-3 flex items-center justify-between rounded-[20px] border border-white/10 bg-black/25 px-3 py-2.5 backdrop-blur-xl md:hidden">
          <div className="flex min-w-0 flex-1 items-center gap-2.5">
            <img src="/branding/icon.png" alt="MixParty" className="h-10 w-10 shrink-0 object-contain" />
            <div className="min-w-0">
              <p className="-skew-x-6 truncate whitespace-nowrap font-[family:var(--font-exo-2)] text-lg font-black tracking-[0.12em]">
                <span className="text-white">MIX</span><span className="bg-gradient-to-r from-purple-400 via-pink-400 to-orange-400 bg-clip-text text-transparent">PARTY</span>
              </p>
              <p className="truncate text-[11px] font-semibold text-white/35">Soirée {party.code}</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <div className="flex items-center gap-1.5">
              <span className="hidden min-[430px]:inline-flex items-center gap-1 whitespace-nowrap rounded-full border border-fuchsia-300/15 bg-fuchsia-500/[0.07] px-2.5 py-1 text-[8px] font-black uppercase tracking-[.12em] text-fuchsia-200/85 shadow-[0_0_14px_rgba(236,72,153,.08)]">
                Inviter
                <span className="translate-x-[1px] text-[11px] leading-none text-fuchsia-300 animate-pulse">→</span>
              </span>

              <button
                type="button"
                onClick={() => setMobileQrOpen(true)}
                className="relative grid h-10 w-10 shrink-0 place-items-center rounded-[14px] border border-fuchsia-300/20 bg-[linear-gradient(145deg,rgba(124,58,237,.18),rgba(236,72,153,.12),rgba(249,115,22,.10))] text-fuchsia-100 shadow-[0_0_20px_rgba(236,72,153,.10)] transition active:scale-[.94]"
                aria-label="Afficher le QR code de la soirée"
              >
                <QrCode className="h-[18px] w-[18px]" />
                <span className="pointer-events-none absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full bg-fuchsia-400/90 shadow-[0_0_10px_rgba(244,114,182,.75)] animate-pulse" />
              </button>
            </div>

            <button
              type="button"
              onClick={() => switchMobileTab("guests")}
              className="flex items-center gap-1.5 whitespace-nowrap rounded-full border border-emerald-400/15 bg-emerald-400/10 px-3 py-2 text-xs font-black text-emerald-300"
            >
              <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.75)]" />
              {party.participants.length} en ligne
            </button>
          </div>
        </header>

        {mobileQrOpen ? (
          <div className="fixed inset-0 z-[12000] flex items-end justify-center bg-[#05030b]/88 px-3 pb-[max(.75rem,env(safe-area-inset-bottom))] pt-[max(.75rem,env(safe-area-inset-top))] backdrop-blur-md md:hidden">
            <button
              type="button"
              aria-label="Fermer le QR code"
              onClick={() => setMobileQrOpen(false)}
              className="absolute inset-0"
            />

            <div className="relative z-10 w-full max-w-[390px] overflow-hidden rounded-[30px] border border-white/10 bg-[#0a0812]/98 p-4 shadow-[0_30px_100px_rgba(0,0,0,.65)]">
              <div className="pointer-events-none absolute -left-20 -top-20 h-48 w-48 rounded-full bg-violet-500/18 blur-3xl" />
              <div className="pointer-events-none absolute -bottom-24 -right-16 h-52 w-52 rounded-full bg-orange-400/12 blur-3xl" />
              <div className="pointer-events-none absolute inset-x-10 top-0 h-px bg-gradient-to-r from-transparent via-fuchsia-300/70 to-transparent" />

              <div className="relative">
                <div className="flex items-start justify-between gap-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-fuchsia-300/20 bg-fuchsia-500/10 text-fuchsia-200">
                      <QrCode className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[9px] font-black uppercase tracking-[.18em] text-fuchsia-300">
                        Invitation MixParty
                      </p>
                      <h2 className="mt-0.5 font-[family:var(--font-exo-2)] text-xl font-black text-white">
                        Invite tes amis
                      </h2>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMobileQrOpen(false)}
                    className="grid h-9 w-9 shrink-0 place-items-center rounded-xl border border-white/10 bg-white/[0.04] text-white/45"
                    aria-label="Fermer"
                  >
                    <X className="h-4 w-4" />
                  </button>
                </div>

                <p className="mt-3 text-[11px] font-semibold leading-5 text-white/38">
                  Fais scanner ce QR code ou partage directement le lien de la soirée.
                </p>

                <div className="mx-auto mt-4 max-w-[260px] rounded-[26px] border border-fuchsia-300/20 bg-[linear-gradient(145deg,rgba(124,58,237,.14),rgba(236,72,153,.09),rgba(249,115,22,.08))] p-2 shadow-[0_0_32px_rgba(236,72,153,.10)]">
                  <div className="rounded-[21px] bg-white p-4">
                    <QRCodeCanvas
                      value={shareUrl || `${window.location.origin}/party/${party.code}`}
                      size={240}
                      level="H"
                      bgColor="#ffffff"
                      fgColor="#10091b"
                      imageSettings={{
                        src: "/branding/icon.png",
                        width: 48,
                        height: 48,
                        excavate: true,
                      }}
                      className="h-auto w-full rounded-xl"
                    />
                  </div>
                </div>

                <div className="mt-4 flex items-center justify-between rounded-[18px] border border-white/10 bg-white/[0.035] px-4 py-3">
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-[.15em] text-white/28">
                      Code soirée
                    </p>
                    <strong className="mt-0.5 block font-[family:var(--font-exo-2)] text-xl font-black tracking-[.17em] text-white">
                      {party.code}
                    </strong>
                  </div>
                  <span className="rounded-full border border-emerald-300/15 bg-emerald-500/[0.07] px-2.5 py-1.5 text-[8px] font-black text-emerald-300">
                    {party.participants.length} en ligne
                  </span>
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => void copyInvitation()}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-[18px] border border-white/10 bg-white/[0.045] px-3 text-[10px] font-black text-white/72 transition active:scale-[.98]"
                  >
                    {copied ? (
                      <Check className="h-4 w-4 text-emerald-300" />
                    ) : (
                      <Copy className="h-4 w-4 text-fuchsia-300" />
                    )}
                    {copied ? "Lien copié" : "Copier le lien"}
                  </button>

                  <button
                    type="button"
                    onClick={() => void shareInvitation()}
                    className="flex min-h-12 items-center justify-center gap-2 rounded-[18px] border border-pink-300/20 bg-gradient-to-r from-violet-600 via-fuchsia-500 to-orange-400 px-3 text-[10px] font-black text-white shadow-[0_12px_28px_rgba(236,72,153,.16)] transition active:scale-[.98]"
                  >
                    <Share2 className="h-4 w-4" />
                    Partager
                  </button>
                </div>

                <p className="mt-3 text-center text-[8px] font-bold text-white/22">
                  Scanner pour rejoindre · aucun compte obligatoire
                </p>
              </div>
            </div>
          </div>
        ) : null}

        <header className="desktop-topbar mb-6 hidden items-center justify-between gap-4 md:flex">

          <div className="group flex min-w-0 items-center gap-3 sm:gap-4">

            <div className="relative shrink-0">
              <div className="absolute inset-2 rounded-full bg-gradient-to-br from-purple-500/30 via-pink-500/25 to-orange-400/20 opacity-60 blur-xl transition duration-500 group-hover:scale-125 group-hover:opacity-90" />
              <img
                src="/branding/icon.png"
                alt=""
                aria-hidden="true"
                className="relative h-20 w-20 object-contain transition duration-500 group-hover:rotate-2 group-hover:scale-105 sm:h-24 sm:w-24"
              />
            </div>

            <div className="min-w-0">
              <div
                aria-label="MixParty"
                className="-skew-x-6 font-[family:var(--font-exo-2)] text-[1.7rem] font-black leading-none tracking-[0.16em] transition-transform duration-300 group-hover:scale-[1.03] min-[420px]:text-[2rem] sm:text-[2.5rem]"
              >
                <span className="text-white drop-shadow-[0_0_14px_rgba(255,255,255,0.16)]">MIX</span>
                <span className="bg-gradient-to-r from-purple-400 via-pink-400 to-orange-400 bg-clip-text text-transparent drop-shadow-[0_0_18px_rgba(236,72,153,0.28)]">PARTY</span>
              </div>
              <p className="mt-2 truncate text-xs font-semibold text-white/35 sm:text-sm">La musique appartient à tout le monde.</p>
            </div>

          </div>

          <div className="flex shrink-0 items-center gap-3 rounded-[20px] border border-white/10 bg-white/[0.045] px-3 py-2.5 shadow-[0_16px_45px_rgba(0,0,0,0.18)] backdrop-blur-xl sm:px-4 sm:py-3">

            <div className="hidden sm:block">
              <p className="text-[10px] font-black uppercase tracking-[0.2em] text-white/30">Soirée</p>
              <p className="font-[family:var(--font-exo-2)] text-lg font-black tracking-[0.12em] text-white">{party.code}</p>
            </div>

            <div className="hidden h-8 w-px bg-white/10 sm:block" />

            <div className="flex items-center gap-2 rounded-full border border-emerald-400/15 bg-emerald-400/10 px-3 py-2 text-xs font-bold text-emerald-300">
              <span className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_10px_rgba(52,211,153,0.75)]" />
              <span>{party.participants.length}</span>
              <span className="hidden text-emerald-200/70 sm:inline">en ligne</span>
            </div>

            <button
              type="button"
              onClick={() => setProfileOverlayOpen(true)}
              className="group inline-flex items-center gap-2 rounded-full border border-fuchsia-300/15 bg-fuchsia-500/[0.08] px-3 py-2 text-xs font-black text-fuchsia-100 transition hover:border-fuchsia-300/30 hover:bg-fuchsia-500/[0.14]"
            >
              <UserRound className="h-4 w-4 transition group-hover:scale-110" />
              <span className="hidden lg:inline">Mon profil</span>
            </button>

          </div>

        </header>

        <section className="desktop-command-deck mb-6 hidden md:grid md:grid-cols-[1.2fr_0.8fr_0.8fr] md:gap-3">
          <div className="desktop-command-card desktop-command-card--hero premium-glass-card">
            <div>
              <p className="desktop-command-label">Session en direct</p>
              <p className="desktop-command-title">La soirée est lancée</p>
            </div>
            <div className="desktop-live-wave" aria-hidden="true">
              {[34, 62, 45, 78, 54, 88, 48, 70, 40].map((height, index) => (
                <span key={index} style={{ height: `${height}%`, animationDelay: `${index * 90}ms` }} />
              ))}
            </div>
          </div>
          <div className="desktop-command-card premium-glass-card">
            <p className="desktop-command-label">Ambiance</p>
            <p className="desktop-command-value">{queue.length} titre{queue.length > 1 ? "s" : ""} en attente</p>
            <p className="desktop-command-meta">Classés automatiquement par votes</p>
          </div>
          <div className="desktop-command-card premium-glass-card">
            <p className="desktop-command-label">Communauté</p>
            <p className="desktop-command-value">{party.participants.length} participant{party.participants.length > 1 ? "s" : ""}</p>
            <p className="desktop-command-meta">Connectés à la soirée {party.code}</p>
          </div>
        </section>

        <div className="desktop-party-grid grid gap-6 lg:grid-cols-[minmax(0,1fr)_380px] xl:grid-cols-[minmax(0,1fr)_410px]">

          <div className="desktop-main-column space-y-6">

            {/* =====================================================
                MOBILE — LECTURE V1
                Player YouTube visible + aucune couche MixParty par-dessus.
                Tout le moteur de lecture existant est conservé.
               ===================================================== */}
            <section
              ref={mobileFloatingPlayerRef}
              className={`${
                activeMobileTab === "playback"
                  ? "!block"
                  : isPlaybackController && party.currentSong
                    ? `!block v54-mobile-playback-floating ${
                        floatingPlayerPosition
                          ? "v54-mobile-playback-floating--positioned"
                          : ""
                      }`
                    : "!hidden"
              } v54-mobile-playback-section md:!hidden`}
              style={mobileFloatingPlayerStyle}
              aria-label="Lecture en cours"
            >
              {mobileFloatingPlayerActive ? (
                <button
                  type="button"
                  className="v54-mobile-floating-drag-handle"
                  aria-label="Déplacer le lecteur vidéo"
                  title="Déplacer le lecteur"
                  onPointerDown={startMobileFloatingPlayerDrag}
                  onPointerMove={moveMobileFloatingPlayer}
                  onPointerUp={stopMobileFloatingPlayerDrag}
                  onPointerCancel={stopMobileFloatingPlayerDrag}
                >
                  <span className="v54-mobile-floating-drag-grip" aria-hidden="true">
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>Déplacer</span>
                </button>
              ) : null}

              {party.currentSong ? (
                <div className="v54-mobile-playback-stack space-y-2.5">
                  {/* PLAYER YOUTUBE — volontairement nu : aucun overlay au-dessus */}
                  <div
                    className={`v54-mobile-video-shell ${
                      activeMobileTab !== "playback" && isPlaybackController
                        ? "v54-mobile-video-shell--floating"
                        : ""
                    } mx-auto w-full max-w-[430px] overflow-hidden rounded-[20px] border border-white/[0.09] bg-black shadow-[0_16px_44px_rgba(0,0,0,.34)]`}
                  >
                    <div className="relative aspect-video w-full overflow-hidden bg-black">
                      {isPlaybackController ? (
                        <div
                          ref={(element) => {
                            if (typeof window !== "undefined" && window.innerWidth < 768) {
                              setPlayerHostElement(element);
                            }
                          }}
                          className="mixparty-youtube-host mixparty-youtube-host--clip-visible absolute inset-0 h-full w-full overflow-hidden bg-black [&>iframe]:!h-full [&>iframe]:!w-full"
                        />
                      ) : (
                        <div className="grid h-full w-full place-items-center bg-black px-5 text-center">
                          <div>
                            <Music4 className="mx-auto h-7 w-7 text-fuchsia-300" />
                            <p className="mt-2 text-sm font-black text-white">
                              Lecture pilotée par le DJ
                            </p>
                            <p className="mt-1 text-xs text-white/40">
                              Le clip YouTube reste visible sur l’appareil qui contrôle la lecture.
                            </p>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* TITRE + VOTES + COMMANDES DJ — PREMIUM MOBILE */}
                  <div className="v54-mobile-now-card relative overflow-hidden rounded-[28px] border border-fuchsia-300/[0.12] bg-[radial-gradient(circle_at_100%_100%,rgba(249,115,22,.11),transparent_34%),radial-gradient(circle_at_0%_0%,rgba(168,85,247,.14),transparent_38%),linear-gradient(145deg,rgba(24,15,38,.96),rgba(9,8,17,.97)_56%,rgba(33,13,24,.94))] p-4 shadow-[0_20px_55px_rgba(0,0,0,.34),0_0_28px_rgba(217,70,239,.055)]">
                    <div className="pointer-events-none absolute inset-x-12 top-0 h-px bg-gradient-to-r from-transparent via-fuchsia-300/35 to-transparent" />

                    <div className="v54-mobile-now-head flex min-w-0 items-center gap-3.5">
                      <img
                        src={getSongArtwork(party.currentSong)}
                        alt=""
                        className="v54-mobile-now-cover h-[66px] w-[66px] shrink-0 rounded-[19px] border border-white/[0.10] object-cover shadow-[0_12px_30px_rgba(0,0,0,.32)]"
                      />

                      <div className="min-w-0 flex-1">
                        <div className="mb-1.5 inline-flex items-center gap-1.5 rounded-full border border-fuchsia-300/20 bg-fuchsia-500/[0.10] px-2.5 py-1 text-[7px] font-black uppercase tracking-[.13em] text-fuchsia-200">
                          <span className="h-1.5 w-1.5 rounded-full bg-fuchsia-400 shadow-[0_0_8px_rgba(244,114,182,.75)]" />
                          En cours
                        </div>
                        <h1 className="v54-mobile-song-title line-clamp-2 break-words font-[family:var(--font-exo-2)] text-[17px] font-black leading-[1.12] text-white">
                          {party.currentSong.title}
                        </h1>
                        <p className="v54-mobile-song-artist mt-1 truncate text-[11px] font-semibold text-white/42">
                          {party.currentSong.artistName || party.currentSong.addedBy}
                        </p>
                      </div>

                      {/* Vote = coeur, plus évident */}
                      <div className="v54-mobile-vote-pill flex h-[54px] min-w-[58px] shrink-0 items-center justify-center gap-1.5 rounded-full border border-pink-300/30 bg-[linear-gradient(135deg,rgba(236,72,153,.24),rgba(249,115,22,.13))] px-3 shadow-[0_0_20px_rgba(236,72,153,.10)]">
                        <Heart className="h-[19px] w-[19px] text-pink-300" />
                        <strong className="font-[family:var(--font-exo-2)] text-[18px] font-black leading-none text-white">
                          {party.currentSong.votes || 0}
                        </strong>
                      </div>
                    </div>

                    {/* Durée / progression */}
                    <div className="v54-mobile-progress mt-3 rounded-[18px] border border-white/[0.06] bg-black/15 px-3 py-2.5">
                      <div className="h-[4px] overflow-hidden rounded-full bg-white/[0.07]">
                        <div
                          className="h-full rounded-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-orange-400"
                          style={{
                            width: `${
                              playbackDurationSeconds > 0
                                ? Math.min(
                                    100,
                                    Math.max(
                                      0,
                                      (playbackTimeSeconds / playbackDurationSeconds) * 100,
                                    ),
                                  )
                                : 0
                            }%`,
                          }}
                        />
                      </div>

                      <div className="mt-1.5 flex items-center justify-between text-[7px] font-black tabular-nums text-white/28">
                        <span>{formatPlaybackTime(playbackTimeSeconds)}</span>
                        <span>{formatPlaybackTime(playbackDurationSeconds)}</span>
                      </div>
                    </div>

                    {/* Fine ligne lumineuse de séparation */}
                    <div className="my-3 h-px bg-gradient-to-r from-transparent via-white/[0.08] to-transparent" />

                    {/* Commandes DJ plus douces / moins carrées */}
                    <div className="v54-mobile-dj-controls grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-3">
                      <button
                        type="button"
                        onClick={() => void previousSong()}
                        disabled={!isPlaybackController}
                        className="v54-mobile-dj-control flex h-[48px] min-w-0 items-center justify-center gap-2 rounded-full border border-violet-300/[0.14] bg-[linear-gradient(145deg,rgba(124,58,237,.10),rgba(255,255,255,.025))] text-white/78 shadow-[inset_0_1px_0_rgba(255,255,255,.04)] transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-25"
                        aria-label="Musique précédente"
                      >
                        <SkipBack className="h-[17px] w-[17px] fill-current" />
                        <span className="v54-mobile-dj-control-label text-[8px] font-black">Préc.</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          if (!isPlaybackController) return;
                          if (tvPlayback.state === 1) {
                            playerRef.current?.pauseVideo?.();
                          } else {
                            resumePlayback();
                          }
                        }}
                        disabled={!isPlaybackController}
                        className="mx-auto flex h-[58px] w-[58px] items-center justify-center rounded-full border border-pink-200/35 bg-[linear-gradient(145deg,#7c3aed,#e11dbe_52%,#fb7185_76%,#f97316)] text-white shadow-[0_0_0_5px_rgba(217,70,239,.08),0_0_26px_rgba(236,72,153,.22)] transition active:scale-[.97] disabled:cursor-not-allowed disabled:opacity-25"
                        aria-label={tvPlayback.state === 1 ? "Mettre en pause" : "Lire"}
                      >
                        {tvPlayback.state === 1 ? (
                          <Pause className="h-5 w-5 fill-current" />
                        ) : (
                          <Play className="ml-0.5 h-5 w-5 fill-current" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => void nextSong()}
                        disabled={!isPlaybackController}
                        className="v54-mobile-dj-control flex h-[48px] min-w-0 items-center justify-center gap-2 rounded-full border border-pink-300/[0.14] bg-[linear-gradient(145deg,rgba(236,72,153,.08),rgba(249,115,22,.045))] text-white/78 shadow-[inset_0_1px_0_rgba(255,255,255,.04)] transition active:scale-[.98] disabled:cursor-not-allowed disabled:opacity-25"
                        aria-label="Musique suivante"
                      >
                        <span className="v54-mobile-dj-control-label text-[8px] font-black">Suiv.</span>
                        <SkipForward className="h-[17px] w-[17px] fill-current" />
                      </button>
                    </div>

                    <div className="mt-3 grid grid-cols-3 gap-2">
                      <div className="rounded-[16px] border border-violet-300/[0.10] bg-violet-500/[0.045] px-2.5 py-2 text-center">
                        <p className="text-[6px] font-black uppercase tracking-[.12em] text-white/25">File</p>
                        <p className="mt-0.5 font-[family:var(--font-exo-2)] text-sm font-black text-violet-200">
                          {(party.songs || []).filter((song) => !song.played).length}
                        </p>
                      </div>
                      <div className="rounded-[16px] border border-pink-300/[0.10] bg-pink-500/[0.045] px-2.5 py-2 text-center">
                        <p className="text-[6px] font-black uppercase tracking-[.12em] text-white/25">Votes</p>
                        <p className="mt-0.5 font-[family:var(--font-exo-2)] text-sm font-black text-pink-200">
                          {party.currentSong.votes || 0}
                        </p>
                      </div>
                      <div className="rounded-[16px] border border-orange-300/[0.10] bg-orange-500/[0.045] px-2.5 py-2 text-center">
                        <p className="text-[6px] font-black uppercase tracking-[.12em] text-white/25">Ambiance</p>
                        <p className="mt-0.5 font-[family:var(--font-exo-2)] text-sm font-black text-orange-200">
                          {partyBrainEnergy}
                        </p>
                      </div>
                    </div>

                    {(() => {
                      const nextQueuedSong = (party.songs || []).find((song) => !song.played);
                      if (!nextQueuedSong) return null;

                      return (
                        <button
                          type="button"
                          onClick={() => switchMobileTab("queue")}
                          className="mt-3 flex w-full items-center gap-2.5 rounded-[17px] border border-white/[0.06] bg-black/15 p-2 text-left transition active:scale-[.99]"
                        >
                          <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-[11px] border border-white/[0.07] bg-white/[0.03]">
                            <img
                              src={getSongArtwork(nextQueuedSong)}
                              alt=""
                              className="h-full w-full object-cover"
                            />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block text-[6.5px] font-black uppercase tracking-[.13em] text-fuchsia-300/70">
                              À suivre
                            </span>
                            <span className="mt-0.5 block truncate text-[9px] font-black text-white/72">
                              {nextQueuedSong.title}
                            </span>
                          </span>
                          <span className="text-[8px] font-black text-white/28">Voir la file →</span>
                        </button>
                      );
                    })()}

                    <div className="mt-3 flex items-center justify-between gap-3">
                      <div className="flex min-w-0 items-center gap-2">
                        {(() => {
                          const owner =
                            party.participants.find(
                              (participant) =>
                                participant.id === party.currentSong?.addedById,
                            ) ||
                            party.participants.find(
                              (participant) =>
                                participant.name === party.currentSong?.addedBy,
                            );

                          return (
                            <img
                              src={
                                owner?.avatar ||
                                defaultAvatarForParticipant(
                                  party.currentSong?.addedById ||
                                    party.currentSong?.addedBy ||
                                    party.currentSong?.videoId ||
                                    "mixparty",
                                )
                              }
                              alt=""
                              className="h-7 w-7 rounded-full border border-white/10 object-cover shadow-[0_4px_12px_rgba(0,0,0,.28)]"
                            />
                          );
                        })()}
                        <span className="truncate text-[8px] font-bold text-white/38">
                          Ajouté par {party.currentSong.addedBy || "Invité"}
                        </span>
                      </div>

                      {!isPlaybackController ? (
                        <span className="shrink-0 rounded-full border border-white/[0.06] bg-white/[0.025] px-2 py-1 text-[6.5px] font-black uppercase tracking-[.08em] text-white/25">
                          DJ uniquement
                        </span>
                      ) : null}
                    </div>
                  </div>

                  {/* RACCOURCI MODE DJ — organisateur uniquement */}
                  {isPartyCreator ? (
                    <button
                      type="button"
                      onClick={() => setMobileDjPanelOpen(true)}
                      className="flex w-full items-center gap-3 rounded-[22px] border border-orange-300/[0.16] bg-[radial-gradient(circle_at_100%_0%,rgba(249,115,22,.12),transparent_36%),linear-gradient(135deg,rgba(33,16,29,.94),rgba(12,10,21,.96))] px-4 py-3.5 text-left shadow-[0_14px_38px_rgba(0,0,0,.24)] active:scale-[.99]"
                    >
                      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] border border-orange-300/20 bg-orange-500/[0.10] text-orange-300 shadow-[0_0_18px_rgba(249,115,22,.08)]">
                        <Headphones className="h-5 w-5" />
                      </span>

                      <span className="min-w-0 flex-1">
                        <span className="block font-[family:var(--font-exo-2)] text-sm font-black text-white">
                          Mode DJ
                        </span>
                        <span className="mt-0.5 block text-[10px] font-semibold text-white/38">
                          Cast, PartyBrain et commandes avancées
                        </span>
                      </span>

                      <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${
                        djModeActive
                          ? "bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,.85)]"
                          : "bg-white/20"
                      }`} />
                    </button>
                  ) : null}

                  {/* PROCHAINES MUSIQUES */}
                  <div className="relative overflow-hidden rounded-[28px] border border-violet-300/[0.10] bg-[radial-gradient(circle_at_100%_0%,rgba(124,58,237,.11),transparent_36%),linear-gradient(145deg,rgba(12,9,24,.96),rgba(7,7,14,.98))] p-3.5 shadow-[0_18px_50px_rgba(0,0,0,.30)]">
                    <div className="mb-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-[8px] font-black uppercase tracking-[.14em] text-violet-300">
                          À venir
                        </p>
                        <h2 className="mt-0.5 font-[family:var(--font-exo-2)] text-base font-black text-white">
                          Prochaines musiques
                        </h2>
                      </div>

                      <button
                        type="button"
                        onClick={() => switchMobileTab("queue")}
                        className="shrink-0 rounded-full border border-violet-300/20 bg-violet-500/[0.10] px-3.5 py-2.5 text-[8.5px] font-black text-violet-100 shadow-[0_0_18px_rgba(124,58,237,.08)] active:scale-[.98]"
                      >
                        Voir toute la file →
                      </button>
                    </div>

                    {queue.length ? (
                      <div className="space-y-2.5">
                        {queue.slice(0, 3).map((song, index) => {
                          const owner =
                            (party.participantProfiles || []).find(
                              (participant) => participant.id === song.addedById,
                            ) ||
                            (party.participantProfiles || []).find(
                              (participant) => participant.name === song.addedBy,
                            ) ||
                            party.participants.find(
                              (participant) => participant.id === song.addedById,
                            ) ||
                            party.participants.find(
                              (participant) => participant.name === song.addedBy,
                            );

                          const ownerAvatar =
                            owner?.avatar ||
                            defaultAvatarForParticipant(
                              song.addedById ||
                                song.addedBy ||
                                song.videoId ||
                                `queue-${index}`,
                            );

                          return (
                            <button
                              key={`mobile-playback-next-${song.videoId}-${song.addedAt}`}
                              type="button"
                              onClick={() => switchMobileTab("queue")}
                              className="flex w-full items-center gap-2.5 rounded-[20px] border border-white/[0.07] bg-[linear-gradient(135deg,rgba(255,255,255,.035),rgba(255,255,255,.018))] p-2.5 text-left shadow-[inset_0_1px_0_rgba(255,255,255,.025)] transition active:scale-[.99] active:bg-white/[0.05]"
                            >
                              <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-fuchsia-300/15 bg-fuchsia-500/[0.08] text-[10px] font-black text-fuchsia-200">
                                {index + 1}
                              </span>

                              <img
                                src={song.thumbnail || getSongArtwork(song)}
                                alt=""
                                className="h-12 w-12 shrink-0 rounded-[15px] border border-white/[0.08] object-cover shadow-[0_8px_18px_rgba(0,0,0,.24)]"
                              />

                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[12px] font-black text-white">
                                  {songLabel(song).title}
                                </span>
                                <span className="mt-0.5 block truncate text-[9px] font-semibold text-white/34">
                                  {songLabel(song).artist}
                                </span>
                              </span>

                              <span className="flex shrink-0 items-center gap-1.5">
                                <img
                                  src={ownerAvatar}
                                  alt={`Ajouté par ${song.addedBy || "un invité"}`}
                                  className="h-7 w-7 rounded-full border border-white/10 object-cover"
                                />
                                <span className="inline-flex min-w-[48px] items-center justify-center gap-1.5 rounded-full border border-pink-300/25 bg-[linear-gradient(135deg,rgba(236,72,153,.18),rgba(249,115,22,.10))] px-2.5 py-1.5 text-[9px] font-black text-white shadow-[0_0_14px_rgba(236,72,153,.07)]">
                                  <Heart className="h-3.5 w-3.5 text-pink-300" />
                                  {song.votes || 0}
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    ) : (
                      <div className="rounded-[17px] border border-dashed border-white/10 bg-black/15 px-4 py-5 text-center">
                        <ListMusic className="mx-auto h-5 w-5 text-white/25" />
                        <p className="mt-2 text-xs font-black text-white/45">
                          La file est vide
                        </p>
                        <button
                          type="button"
                          onClick={() => switchMobileTab("add")}
                          className="mt-3 rounded-xl border border-fuchsia-300/15 bg-fuchsia-500/10 px-3 py-2 text-[9px] font-black text-fuchsia-100"
                        >
                          Ajouter une musique
                        </button>
                      </div>
                    )}
                  </div>

                  {youtubeError !== null ? (
                    <div className="rounded-2xl border border-red-400/15 bg-red-500/[0.06] px-3 py-2 text-xs text-red-200">
                      Erreur YouTube {youtubeError}
                    </div>
                  ) : null}

                  {resumeRequired && isPlaybackController ? (
                    <button
                      type="button"
                      onClick={resumePlayback}
                      className="flex w-full items-center justify-center gap-2 rounded-2xl border border-fuchsia-300/20 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 px-4 py-3 text-sm font-black text-white"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      Reprendre la lecture
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="rounded-[24px] border border-white/[0.08] bg-[#0b0914]/90 px-5 py-10 text-center shadow-[0_18px_55px_rgba(0,0,0,.28)]">
                  <img src="/branding/icon.png" alt="" className="mx-auto h-14 w-14 object-contain" />
                  <h1 className="mt-4 font-[family:var(--font-exo-2)] text-xl font-black">
                    Prêt à lancer la soirée ?
                  </h1>
                  <p className="mx-auto mt-2 max-w-[280px] text-sm leading-6 text-white/40">
                    Ajoute des morceaux à la file et lance la première musique.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      if (queue.length && isPlaybackController) {
                        void nextSong();
                        return;
                      }
                      switchMobileTab(queue.length ? "queue" : "add");
                    }}
                    className="mt-5 rounded-2xl border border-fuchsia-300/20 bg-gradient-to-r from-violet-600 via-fuchsia-600 to-orange-500 px-5 py-3 text-sm font-black text-white"
                  >
                    {queue.length && isPlaybackController
                      ? "Lancer la soirée"
                      : queue.length
                        ? "Voir la file"
                        : "Ajouter une musique"}
                  </button>
                </div>
              )}
            </section>

            <section className="!hidden v53-player-shell premium-glass-card md:!block">
              <div className="v53-player-header">
                <div className="v53-player-live">
                  <span className="v53-player-live__dot" />
                  <div>
                    <p>En lecture</p>
                    <h1>Console DJ</h1>
                  </div>
                </div>
                <div className="v53-player-audience">
                  <UsersRound className="h-4 w-4" />
                  <strong>{party.participants.length}</strong>
                  <span>personne{party.participants.length > 1 ? "s" : ""}</span>
                </div>
              </div>

              {party.currentSong ? (
                <div className="dj-console-redesign">
                  <div className="dj-console-main">
                    <div
                      className={`dj-console-cover yt-compliance-desktop-player ${
                        isPlaybackController ? "dj-console-cover--clip" : hasHdCover(party.currentSong) ? "dj-console-cover--hd" : "dj-console-cover--logo"
                      }`}
                      style={!isPlaybackController && hasHdCover(party.currentSong) ? { backgroundImage: `url(${getSongArtwork(party.currentSong)})` } : undefined}
                    >
                      {isPlaybackController ? (
                        <div
                          ref={(element) => {
                            if (
                              (typeof window === "undefined" || window.innerWidth >= 768) &&
                              !tvModeActive
                            ) {
                              setPlayerHostElement(element);
                            }
                          }}
                          className="mixparty-youtube-host mixparty-youtube-host--clip-visible absolute inset-0 h-full w-full min-w-0 max-w-full overflow-hidden bg-black [&>iframe]:!h-full [&>iframe]:!w-full"
                        />
                      ) : (
                        <>
                          <span className="dj-console-cover__glow" />
                          <img
                            src={getSongArtwork(party.currentSong)}
                            alt={hasHdCover(party.currentSong) ? `Jaquette de ${party.currentSong.title}` : "Logo MixParty"}
                          />
                        </>
                      )}
                    </div>

                    <div className="dj-console-track">
                      <div className="dj-console-track__topline">
                        <span className="dj-console-status"><Radio className="h-3.5 w-3.5" /> En cours</span>
                        <span className="dj-console-added">Ajouté par <strong>{party.currentSong.addedBy}</strong></span>
                      </div>
                      <h2>{party.currentSong.title}</h2>
                      <p>{party.currentSong.artistName || party.currentSong.addedBy}</p>

                      <div className="dj-console-timeline">
                        <div className="dj-console-timeline__times">
                          <span>{formatPlaybackTime(isPlaybackController ? tvPlayback.time : remotePlayback.time)}</span>
                          <span>{formatPlaybackTime(tvPlayback.duration || party.currentSong.durationSeconds || 0)}</span>
                        </div>
                        <input
                          type="range"
                          min="0"
                          max={Math.max(1, tvPlayback.duration || party.currentSong.durationSeconds || 1)}
                          step="0.25"
                          value={Math.min(tvPlayback.duration || party.currentSong.durationSeconds || 1, isPlaybackController ? tvPlayback.time : remotePlayback.time)}
                          onChange={(event) => seekPlayback(Number(event.target.value))}
                          disabled={!isPlaybackController}
                          className="dj-console-seek"
                          aria-label="Avancer ou reculer dans la musique"
                        />
                        <div className="dj-console-waveform" aria-hidden="true">
                          {[38,72,46,88,58,95,44,76,52,84,34,68,48,92,56,80,42,70,50,86,36,64,54,90,46,74,40,82,58,96,44,72,52,88].map((height,index)=><span key={index} style={{ height:`${height}%`, animationDelay:`${index * 45}ms` }} />)}
                        </div>
                      </div>

                      <div className="dj-console-actions">
                        <button
                          type="button"
                          onClick={tvPlayback.state === 1 ? () => playerRef.current?.pauseVideo?.() : resumePlayback}
                          className="dj-console-play"
                          aria-label={tvPlayback.state === 1 ? "Mettre en pause" : "Lire"}
                        >
                          {tvPlayback.state === 1 ? <Pause className="h-7 w-7" /> : <Play className="h-7 w-7 fill-current" />}
                        </button>
                        {isPlaybackController && (
                          <button type="button" onClick={nextSong} className="dj-console-next">
                            <SkipForward className="h-5 w-5 fill-current" />
                            <span>Passer au suivant</span>
                            <small>{queue.length} titre{queue.length > 1 ? "s" : ""} en attente</small>
                          </button>
                        )}
                        <div className="dj-console-votes">
                          <ArrowBigUp className="h-5 w-5" />
                          <strong>{party.currentSong.votes || 0}</strong>
                          <span>votes</span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <aside className="dj-console-activity">
                    <div className="dj-console-activity__header">
                      <div>
                        <span>En direct</span>
                        <h3>Dernières interactions</h3>
                      </div>
                      <Activity className="h-5 w-5" />
                    </div>
                    <div className="dj-console-activity__list">
                      {(djInteractions.length ? djInteractions : [
                        ...queue.slice(0, 2).map((song, index) => ({
                          id: `fallback-add-${index}`,
                          kind: "add" as const,
                          name: song.addedBy || "Un invité",
                          avatar: avatarForInteraction(song.addedBy || "Un invité", song.addedById),
                          detail: `a ajouté ${song.title}`,
                          at: song.addedAt,
                        })),
                        ...party.participants.slice(0, 2).map((participant, index) => ({
                          id: `fallback-join-${index}`,
                          kind: "join" as const,
                          name: participant.name,
                          avatar: participant.avatar || defaultAvatarForParticipant(participant.id),
                          detail: "est en ligne dans la soirée",
                          at: Date.now(),
                        })),
                      ]).slice(0, 5).map((interaction) => (
                        <div key={interaction.id} className="dj-console-activity__item">
                          <span className={`dj-console-activity__icon dj-console-activity__icon--${interaction.kind} overflow-hidden p-0`}>
                            <img
                              src={interaction.avatar || avatarForInteraction(interaction.name)}
                              alt={`Photo de profil de ${interaction.name}`}
                              className="h-full w-full object-cover"
                            />
                          </span>
                          <div>
                            <strong>{interaction.name}</strong>
                            <p>{interaction.detail}</p>
                          </div>
                        </div>
                      ))}
                      {!djInteractions.length && !queue.length && !party.participants.length && (
                        <p className="dj-console-activity__empty">Les votes, ajouts et arrivées apparaîtront ici.</p>
                      )}
                    </div>
                  </aside>

                  {youtubeError !== null && (
                    <div className="dj-console-error">
                      <p>Erreur YouTube {youtubeError}</p>
                      <span>Le lecteur audio rencontre un problème sur ce morceau.</span>
                    </div>
                  )}
                  {resumeRequired && (
                    <div className="dj-console-resume">
                      <button type="button" onClick={resumePlayback}><Play className="h-5 w-5 fill-current" /> Reprendre la lecture</button>
                    </div>
                  )}
                </div>
              ) : (
                <div className="v53-player-empty"><div><Music4 className="h-7 w-7" /></div><h2>Aucun morceau en lecture</h2><p>Ajoute des musiques à la file puis lance le DJ.</p><button onClick={nextSong} className="party-action party-action--purple group mt-5 rounded-2xl px-6 py-3"><span className="party-action__shine" aria-hidden="true" /><span className="party-action__content flex items-center justify-center gap-2"><Play className="h-4 w-4 fill-current" />Lancer le DJ</span></button></div>
              )}

              <div className="mt-4 border-t border-white/[0.07] pt-4 md:hidden">
                <div className="mb-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[10px] font-black uppercase tracking-[0.18em] text-purple-300">
                      À suivre
                    </p>
                    <h3 className="mt-1 text-base font-black">Prochaines musiques</h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => switchMobileTab("queue")}
                    className="rounded-full border border-purple-400/15 bg-purple-500/10 px-3 py-1.5 text-[11px] font-black text-purple-200"
                  >
                    Voir la file
                  </button>
                </div>

                {queue.length > 0 ? (
                  <div className="space-y-2">
                    {queue.slice(0, 4).map((song, index) => (
                      <button
                        key={`playback-next-${song.videoId}-${song.addedAt}`}
                        type="button"
                        onClick={() => switchMobileTab("queue")}
                        className="flex w-full items-center gap-3 rounded-2xl border border-white/[0.07] bg-black/20 p-2.5 text-left"
                      >
                        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl border border-purple-400/15 bg-purple-500/10 text-xs font-black text-purple-200">
                          {index + 1}
                        </span>
                        <img
                          src={song.thumbnail}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-xl object-cover"
                        />
                        <span className="min-w-0 flex-1">
                          <span className="block truncate text-sm font-black text-white">
                            {songLabel(song).title}
                          </span>
                          <span className="mt-0.5 block truncate text-xs text-white/40">
                            {songLabel(song).artist}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full border border-fuchsia-400/15 bg-fuchsia-500/10 px-2.5 py-1 text-xs font-black text-fuchsia-200">
                          {song.votes} vote{song.votes > 1 ? "s" : ""}
                        </span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="rounded-2xl border border-dashed border-white/10 bg-black/15 px-4 py-5 text-center text-sm text-white/40">
                    Aucun morceau en attente.
                  </div>
                )}
              </div>
            </section>

            {/* =====================================================
                MOBILE — FILE V1 PREMIUM
                Refonte visuelle inspirée de la maquette validée.
                Le moteur de votes / suppression / lecture reste inchangé.
               ===================================================== */}
            <section
              className={`${activeMobileTab === "queue" ? "block" : "hidden"} md:hidden`}
              aria-label="File d’attente"
            >
              <div className="space-y-3.5">
                {party.currentSong ? (
                  <div className="overflow-hidden rounded-[26px] border border-fuchsia-300/25 bg-[radial-gradient(circle_at_0%_0%,rgba(236,72,153,.14),transparent_35%),radial-gradient(circle_at_100%_100%,rgba(249,115,22,.08),transparent_34%),linear-gradient(145deg,rgba(18,12,31,.98),rgba(8,8,18,.99))] p-3.5 shadow-[0_18px_55px_rgba(0,0,0,.34),0_0_28px_rgba(236,72,153,.08)]">
                    <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-pink-300/15 bg-black/30 px-3 py-1.5 text-[9px] font-black uppercase tracking-[.12em] text-white/85">
                      <span className="h-2 w-2 rounded-full bg-pink-400 shadow-[0_0_12px_rgba(244,114,182,.85)]" />
                      Lecture en cours
                    </div>

                    <div className="grid grid-cols-[94px_minmax(0,1fr)_52px] items-center gap-3">
                      <img
                        src={party.currentSong.thumbnail || getSongArtwork(party.currentSong)}
                        alt=""
                        className="h-[94px] w-[94px] rounded-[18px] border border-white/10 object-cover shadow-[0_12px_30px_rgba(0,0,0,.38)]"
                      />

                      <div className="min-w-0">
                        <p className="truncate font-[family:var(--font-exo-2)] text-[18px] font-black text-white">
                          {songLabel(party.currentSong).title}
                        </p>
                        <p className="mt-1 truncate text-[12px] font-semibold text-white/46">
                          {songLabel(party.currentSong).artist}
                        </p>

                        <div className="mt-3 flex items-center gap-2">
                          <span className="text-[10px] font-black text-white/72">
                            {formatPlaybackTime(playbackTimeSeconds)}
                          </span>
                          <div className="relative h-1.5 min-w-0 flex-1 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-pink-500 via-fuchsia-500 to-orange-400 shadow-[0_0_12px_rgba(236,72,153,.45)]"
                              style={{
                                width: `${playbackDurationSeconds > 0 ? Math.min(100, (playbackTimeSeconds / playbackDurationSeconds) * 100) : 0}%`,
                              }}
                            />
                          </div>
                          <span className="text-[10px] font-black text-white/72">
                            {formatPlaybackTime(playbackDurationSeconds)}
                          </span>
                        </div>

                        <div className="mt-3 flex items-center gap-3 text-[10px] font-bold text-white/52">
                          <span className="text-orange-200">🔥 {party.currentSong.votes || 0} vote{Number(party.currentSong.votes || 0) > 1 ? "s" : ""}</span>
                          <span className="h-4 w-px bg-white/10" />
                          <span>Ambiance {Math.min(99, Math.max(35, 55 + Number(party.currentSong.votes || 0) * 3))} 🔥</span>
                        </div>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          if (!isPlaybackController) return;
                          if (tvPlayback.state === 1) playerRef.current?.pauseVideo?.();
                          else resumePlayback();
                        }}
                        disabled={!isPlaybackController}
                        className="grid h-[52px] w-[52px] place-items-center rounded-full border border-pink-300/45 bg-[linear-gradient(145deg,rgba(236,72,153,.12),rgba(249,115,22,.08))] text-white shadow-[0_0_0_4px_rgba(236,72,153,.06),0_0_24px_rgba(236,72,153,.22)] active:scale-[.97] disabled:opacity-30"
                        aria-label={tvPlayback.state === 1 ? "Mettre en pause" : "Lire"}
                      >
                        {tvPlayback.state === 1 ? <Pause className="h-5 w-5 fill-current" /> : <Play className="ml-0.5 h-5 w-5 fill-current" />}
                      </button>
                    </div>
                  </div>
                ) : null}

                <div className="flex items-end justify-between gap-3 px-0.5 pt-1">
                  <div className="min-w-0">
                    <p className="font-[family:var(--font-exo-2)] text-[20px] font-black text-white">
                      À suivre dans la file
                    </p>
                  </div>
                  <p className="shrink-0 text-[11px] font-semibold text-white/38">
                    {queue.length} morceau{queue.length > 1 ? "x" : ""}
                  </p>
                </div>

                <div className="grid grid-cols-3 overflow-hidden rounded-[17px] border border-white/[0.08] bg-black/25 p-1 shadow-[inset_0_1px_0_rgba(255,255,255,.025)]">
                  {([
                    ["all", "Toute la file", ListMusic],
                    ["votes", "Les + votées", TrendingUp],
                    ["recent", "Ajouts récents", Sparkles],
                  ] as const).map(([id, label, Icon]) => {
                    const active = queueMobileView === id;
                    return (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setQueueMobileView(id)}
                        className={`flex min-w-0 items-center justify-center gap-1.5 rounded-[13px] px-2 py-2.5 text-[9px] font-black transition ${
                          active
                            ? "border border-pink-300/25 bg-[linear-gradient(135deg,rgba(236,72,153,.16),rgba(124,58,237,.13))] text-white shadow-[0_0_18px_rgba(236,72,153,.10)]"
                            : "border border-transparent text-white/42"
                        }`}
                      >
                        <Icon className="h-3.5 w-3.5 shrink-0" />
                        <span className="truncate">{label}</span>
                      </button>
                    );
                  })}
                </div>

                {mobileQueue.length ? (
                  <div className="space-y-2.5">
                    {mobileQueue.map((song) => {
                      const queueIndex = queue.findIndex((item) => item.addedAt === song.addedAt);
                      const originalIndex = songs.findIndex((item) => item.addedAt === song.addedAt);
                      const creatorToken =
                        typeof window !== "undefined"
                          ? localStorage.getItem(`mixparty_creator_${code}`) || ""
                          : "";
                      const canRemove =
                        Boolean(creatorToken) ||
                        Boolean(song.addedById && participantId && song.addedById === participantId);
                      const hasVoted = Boolean(
                        (participantId && Array.isArray(song.voterIds) && song.voterIds.includes(participantId)) ||
          (playerName &&
                          Array.isArray(song.voters) &&
                          song.voters.some(
                            (voter) =>
                              String(voter || "").trim().toLowerCase() ===
                              playerName.trim().toLowerCase(),
                          )),
                      );
                      const isRecent = Date.now() - Number(song.addedAt || 0) < 10 * 60 * 1000;
                      const isTop = queueIndex === 0 && Number(song.votes || 0) > 0;

                      return (
                        <div
                          key={`mobile-premium-queue-${song.videoId}-${song.addedAt}`}
                          className="grid min-w-0 grid-cols-[34px_54px_minmax(0,1fr)_56px] items-center gap-2.5 overflow-hidden rounded-[20px] border border-white/[0.075] bg-[linear-gradient(135deg,rgba(255,255,255,.042),rgba(255,255,255,.018))] p-2.5 shadow-[inset_0_1px_0_rgba(255,255,255,.025),0_10px_26px_rgba(0,0,0,.18)]"
                        >
                          <span className={`grid h-8 w-8 place-items-center rounded-full text-[12px] font-black ${queueIndex < 3 ? "border border-pink-300/18 bg-gradient-to-br from-fuchsia-500/20 to-orange-500/12 text-orange-200" : "bg-white/[0.045] text-white/48"}`}>
                            {queueIndex + 1}
                          </span>

                          <img
                            src={song.thumbnail || getSongArtwork(song)}
                            alt=""
                            className="h-[54px] w-[54px] rounded-[13px] border border-white/[0.08] object-cover shadow-[0_8px_18px_rgba(0,0,0,.28)]"
                          />

                          <div className="min-w-0 overflow-hidden">
                            <p className="line-clamp-2 min-w-0 break-words text-[13px] font-black leading-[1.25] text-white">
                              {songLabel(song).title}
                            </p>
                            <p className="mt-0.5 truncate text-[11px] font-semibold text-white/45">
                              {songLabel(song).artist}
                            </p>
                            <div className="mt-1 flex min-w-0 items-center gap-1.5">
                              {isTop ? (
                                <span className="shrink-0 rounded-md border border-pink-300/20 bg-pink-500/[0.10] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[.06em] text-pink-200">
                                  Tendance 🔥
                                </span>
                              ) : isRecent ? (
                                <span className="shrink-0 rounded-md border border-orange-300/20 bg-orange-500/[0.10] px-1.5 py-0.5 text-[9px] font-black uppercase tracking-[.06em] text-orange-200">
                                  Nouveau
                                </span>
                              ) : null}
                              <p className="min-w-0 truncate text-[10px] font-semibold text-white/35">
                                Ajouté par {song.addedBy || "Invité"}
                              </p>
                            </div>
                          </div>

                          <div className="flex shrink-0 flex-col items-center gap-1.5">
                            <span className="text-center text-[13px] font-black leading-none text-white">
                              {song.votes}
                            </span>
                            <span className="text-[9px] font-bold text-white/40">vote{Number(song.votes) > 1 ? "s" : ""}</span>
                            <button
                              type="button"
                              onClick={() => vote(originalIndex)}
                              className={`inline-flex h-11 w-11 shrink-0 items-center justify-center bg-transparent p-0 transition-all duration-200 active:scale-[.86] ${
                                voteBurst === `${song.videoId}-${song.addedAt}` ? "scale-110" : ""
                              }`}
                              aria-label={hasVoted ? `Retirer mon vote pour ${song.title}` : `J'aime ${song.title}`}
                              aria-pressed={hasVoted}
                            >
                              <Heart
                                className={`h-8 w-8 shrink-0 transition-all duration-200 ${
                                  hasVoted
                                    ? "scale-110 fill-pink-500 text-pink-300 drop-shadow-[0_0_10px_rgba(236,72,153,.95)]"
                                    : "fill-transparent text-white/50 hover:text-pink-300"
                                }`}
                                strokeWidth={hasVoted ? 2.2 : 1.9}
                              />
                            </button>
                            {canRemove ? (
                              <button
                                type="button"
                                onClick={() => removeSong(originalIndex, song)}
                                className="inline-flex min-h-6 items-center gap-1 text-[9px] font-black uppercase tracking-[.04em] text-red-300/75 transition hover:text-red-200"
                                aria-label={`Supprimer ${song.title} de la file`}
                              >
                                <Trash2 className="h-3 w-3" />
                                <span>Retirer</span>
                              </button>
                            ) : null}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <div className="rounded-[22px] border border-dashed border-white/10 bg-black/20 px-6 py-10 text-center">
                    <div className="mx-auto grid h-14 w-14 place-items-center rounded-2xl border border-purple-400/15 bg-purple-500/10">
                      <ListMusic className="h-6 w-6 text-purple-300" />
                    </div>
                    <p className="mt-3 font-black">La file est vide</p>
                    <p className="mt-1 text-sm text-white/40">Recherche un titre pour lancer la soirée.</p>
                  </div>
                )}

                {myQueuedSongIndex >= 0 ? (
                  <div className="relative overflow-hidden rounded-[22px] border border-fuchsia-300/20 bg-[radial-gradient(circle_at_100%_50%,rgba(249,115,22,.12),transparent_36%),linear-gradient(135deg,rgba(42,10,48,.82),rgba(12,9,23,.96))] p-4 shadow-[0_16px_46px_rgba(0,0,0,.26)]">
                    <div className="absolute inset-y-0 right-0 w-[42%] bg-[linear-gradient(90deg,transparent,rgba(236,72,153,.06))]" aria-hidden="true" />
                    <div className="relative flex items-center gap-3.5">
                      <span className="grid h-14 w-14 shrink-0 place-items-center rounded-full border border-pink-300/25 bg-[conic-gradient(from_180deg,#7c3aed,#ec4899,#f97316,#7c3aed)] p-[3px] shadow-[0_0_24px_rgba(236,72,153,.18)]">
                        <span className="grid h-full w-full place-items-center rounded-full bg-[#110b1d] text-orange-200">
                          <Gauge className="h-6 w-6" />
                        </span>
                      </span>
                      <div className="min-w-0">
                        <p className="font-[family:var(--font-exo-2)] text-[14px] font-black text-white">
                          Temps estimé avant ton morceau
                        </p>
                        <p className="mt-1 text-[12px] font-semibold text-white/58">
                          Tu es <strong className="text-orange-300">{myQueuedSongIndex + 1}{myQueuedSongIndex === 0 ? "er" : "e"}</strong> dans la file
                        </p>
                        <p className="mt-0.5 text-[11px] font-semibold text-white/38">
                          {estimatedWaitMinutes > 0 ? `Environ ${estimatedWaitMinutes} min d’attente` : "Ton morceau arrive bientôt"}
                        </p>
                      </div>
                    </div>
                  </div>
                ) : null}
              </div>
            </section>

            <section className="v53-queue-panel premium-glass-card hidden md:block">

              <div className="v53-queue-header">

                <div>

                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-purple-400">
                    Prochaine sélection
                  </p>

                  <h2 className="mt-1 text-2xl font-black">
                    File d’attente DJ
                  </h2>

                </div>

                <div className="v53-queue-count">

                  {queue.length} morceau{queue.length > 1 ? "x" : ""}

                </div>

              </div>

              {queue.length > 0 ? (
                <div className="v53-queue-list w-full min-w-0 max-w-full overflow-x-hidden">

                  {queue.map((song, index) => {
                    const originalIndex = songs.findIndex(
                      (item) => item.addedAt === song.addedAt
                    );
const creatorToken =
  typeof window !== "undefined"
    ? localStorage.getItem(`mixparty_creator_${code}`) || ""
    : "";

const canRemove =
  Boolean(creatorToken) ||
  Boolean(
    song.addedById &&
    participantId &&
    song.addedById === participantId
  );

const hasVoted = Boolean(
  (participantId && Array.isArray(song.voterIds) && song.voterIds.includes(participantId)) ||
          (playerName &&
    Array.isArray(song.voters) &&
    song.voters.some(
      (voter) =>
        String(voter || "").trim().toLowerCase() ===
        playerName.trim().toLowerCase(),
    )),
);
                    return (
                      <div
                          key={`${song.videoId}-${song.addedAt}`}
  className={`v53-queue-item min-w-0 max-w-full overflow-hidden ${index === 0 ? "v53-queue-item--next" : ""}`}
                        style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
                      >

                        <div
                          className="v53-queue-rank"
                        >
                          {index === 0 ? <Play className="h-4 w-4 fill-current" /> : index + 1}
                        </div>

                        <img
                          src={song.thumbnail || getSongArtwork(song)}
                          alt={song.title}
                          className="v53-queue-cover"
                        />

                        <div className="min-w-0 overflow-hidden">

                          {index === 0 && (
                            <p className="mb-1 text-[10px] font-black uppercase tracking-[0.18em] text-purple-300">
                              Prochaine musique
                            </p>
                          )}

                          <p className="v53-queue-title line-clamp-2 min-w-0 max-w-full break-words [overflow-wrap:anywhere]">{songLabel(song).title}</p>
                          <p className="v53-queue-artist min-w-0 max-w-full truncate">{songLabel(song).artist}</p>

                          <div className="v53-queue-added min-w-0 max-w-full overflow-hidden">
                            <span className="v53-queue-avatar shrink-0">
                              <img
                                src={avatarForInteraction(song.addedBy, song.addedById)}
                                alt=""
                              />
                            </span>
                            <span className="min-w-0 truncate">
                              Ajouté par <strong className="truncate">{song.addedBy}</strong>
                            </span>
                          </div>

                          <div className="mt-3 flex w-full min-w-0 items-center justify-between gap-3">
                            <div className="flex min-w-0 items-center gap-2">
                              <span className="text-[15px] font-black text-white">
                                {song.votes}
                              </span>
                              <span className="text-[10px] font-bold uppercase tracking-[.08em] text-white/30">
                                vote{song.votes > 1 ? "s" : ""}
                              </span>
                            </div>

                            <div className="flex shrink-0 items-center gap-2">
                              <button
                                type="button"
                                onClick={() => vote(originalIndex)}
                                className={`desktop-queue-heart inline-flex h-12 w-12 shrink-0 items-center justify-center rounded-full border bg-black/20 p-0 transition-all duration-200 active:scale-[.86] ${
                                  hasVoted
                                    ? "border-pink-300/35 bg-pink-500/[0.10] shadow-[0_0_22px_rgba(236,72,153,.18)]"
                                    : "border-white/[0.08] hover:border-pink-300/25 hover:bg-pink-500/[0.06]"
                                } ${
                                  voteBurst === `${song.videoId}-${song.addedAt}` ? "scale-110" : ""
                                }`}
                                aria-label={hasVoted ? `Retirer mon vote pour ${song.title}` : `J'aime ${song.title}`}
                                aria-pressed={hasVoted}
                                title={hasVoted ? "Retirer mon vote" : "J'aime"}
                              >
                                <Heart
                                  className={`h-7 w-7 shrink-0 transition-all duration-200 ${
                                    hasVoted
                                      ? "scale-110 fill-pink-500 text-pink-300 drop-shadow-[0_0_10px_rgba(236,72,153,.95)]"
                                      : "fill-transparent text-white/45 hover:text-pink-300"
                                  }`}
                                  strokeWidth={hasVoted ? 2.2 : 1.9}
                                />
                              </button>

                              {canRemove && (
                                <button
                                  type="button"
                                  onClick={() => removeSong(originalIndex, song)}
                                  className="grid h-11 w-11 shrink-0 place-items-center rounded-xl border border-red-400/20 bg-red-500/10 text-red-200 transition hover:bg-red-500/15 active:scale-95"
                                  aria-label={`Supprimer ${song.title}`}
                                  title="Supprimer cette musique"
                                >
                                  <Trash2 className="h-4 w-4" />
                                </button>
                              )}
                            </div>
                          </div>
                        </div>


                      </div>
                    );
                  })}

                </div>
              ) : (
                <div className="rounded-[22px] border border-dashed border-white/10 bg-black/20 px-6 py-12 text-center">

                  <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl border border-purple-400/15 bg-purple-500/10">
                    <ListMusic className="h-6 w-6 text-purple-300" />
                  </div>

                  <p className="mt-3 font-black">
                    La file est vide
                  </p>

                  <p className="mt-1 text-sm text-white/40">
                    Recherche un titre pour lancer la soirée.
                  </p>

                </div>
              )}

            </section>

            

                        {/* =====================================================
                MOBILE — RECHERCHE MUSIQUE V1
                Suggestions artistes = MusicBrain/MusicBrainz, 0 quota YouTube.
                YouTube n'est interrogé qu'au lancement d'une vraie recherche
                si MusicBrain ne possède pas déjà assez de résultats.
               ===================================================== */}
            <section
              className={`${activeMobileTab === "add" ? "block" : "hidden"} space-y-3 md:hidden`}
              aria-label="Rechercher une musique"
            >
              {/* Mini lecture en cours */}
              {party.currentSong ? (
                <button
                  type="button"
                  onClick={() => switchMobileTab("playback")}
                  className="v54-mobile-mini-player relative flex w-full min-w-0 items-center gap-3 overflow-hidden rounded-[20px] border border-white/[0.08] bg-[linear-gradient(135deg,rgba(26,15,39,.92),rgba(10,9,18,.96))] p-2.5 pb-3 text-left shadow-[0_12px_34px_rgba(0,0,0,.22)]"
                >
                  <img
                    src={getSongArtwork(party.currentSong)}
                    alt=""
                    className="h-12 w-12 shrink-0 rounded-[13px] border border-white/[0.08] object-cover"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="v54-mobile-mini-title block line-clamp-2 break-words text-[12px] font-black leading-tight text-white">
                      {party.currentSong.title}
                    </span>
                    <span className="mt-0.5 block truncate text-[9px] font-semibold text-white/38">
                      {party.currentSong.artistName || party.currentSong.addedBy}
                    </span>
                  </span>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-fuchsia-300/20 bg-fuchsia-500/[0.10] text-fuchsia-200">
                    {tvPlayback.state === 1 ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    )}
                  </span>

                  <span className="pointer-events-none absolute inset-x-0 bottom-0 h-[2px] bg-white/[0.05]">
                    <span
                      className="block h-full bg-gradient-to-r from-violet-500 via-fuchsia-500 to-orange-400"
                      style={{
                        width: `${
                          playbackDurationSeconds > 0
                            ? Math.min(100, Math.max(0, (playbackTimeSeconds / playbackDurationSeconds) * 100))
                            : 0
                        }%`,
                      }}
                    />
                  </span>
                </button>
              ) : null}

              {/* Recherche */}
              <div className="rounded-[24px] border border-white/[0.08] bg-[radial-gradient(circle_at_100%_0%,rgba(236,72,153,.10),transparent_34%),linear-gradient(145deg,rgba(17,11,29,.96),rgba(8,7,14,.98))] p-3.5 shadow-[0_16px_44px_rgba(0,0,0,.26)]">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[8px] font-black uppercase tracking-[.17em] text-fuchsia-300">
                      Ajouter un morceau
                    </p>
                    <h2 className="mt-0.5 font-[family:var(--font-exo-2)] text-lg font-black text-white">
                      Trouve le son parfait
                    </h2>
                  </div>
                  <span className="rounded-full border border-emerald-300/10 bg-emerald-500/[0.05] px-2.5 py-1 text-[7px] font-black text-emerald-300">
                    MusicBrain
                  </span>
                </div>

                <div className="relative mt-3">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4.5 w-4.5 -translate-y-1/2 text-white/30" />
                  <input
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setActiveSearchCategory(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        void searchYoutube();
                      }
                    }}
                    placeholder="Rechercher un titre ou un artiste"
                    autoComplete="off"
                    className="h-12 w-full rounded-[17px] border border-white/[0.09] bg-black/25 pl-11 pr-12 text-[13px] font-semibold text-white outline-none placeholder:text-white/25 focus:border-fuchsia-300/35"
                  />
                  <button
                    type="button"
                    onClick={() => void searchYoutube()}
                    disabled={!search.trim() || searching}
                    className="absolute right-1.5 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-[13px] border border-fuchsia-300/15 bg-fuchsia-500/[0.10] text-fuchsia-200 disabled:opacity-30"
                    aria-label="Rechercher"
                  >
                    <Search className={`h-4 w-4 ${searching ? "animate-pulse" : ""}`} />
                  </button>

                  {search.trim().length >= 1 ? (
                    <div className="absolute left-0 right-0 top-[54px] z-40 overflow-hidden rounded-[18px] border border-fuchsia-300/[0.14] bg-[#0b0914]/[0.985] shadow-[0_18px_50px_rgba(0,0,0,.52)] backdrop-blur-xl">
                      <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
                        <span className="text-[7px] font-black uppercase tracking-[.13em] text-fuchsia-300">
                          Artistes
                        </span>
                        <span className="text-[6.5px] font-bold text-emerald-300/55">
                          MusicBrain · 0 quota YouTube
                        </span>
                      </div>

                      {artistSuggestionsLoading ? (
                        <div className="px-3 py-3 text-[9px] font-bold text-white/35">
                          Recherche d’artistes…
                        </div>
                      ) : artistSuggestions.length > 0 ? (
                        <div className="max-h-[250px] overflow-y-auto p-1.5">
                          {artistSuggestions.slice(0, 8).map((artist) => (
                            <button
                              key={`artist-autocomplete-${artist.id}`}
                              type="button"
                              onClick={() => searchArtistFromSuggestion(artist.name)}
                              className="flex w-full items-center gap-2.5 rounded-[13px] px-2 py-2 text-left active:bg-white/[0.06]"
                            >
                              <span className="grid h-9 w-9 shrink-0 place-items-center overflow-hidden rounded-full border border-fuchsia-300/20 bg-[linear-gradient(145deg,rgba(124,58,237,.28),rgba(236,72,153,.18))]">
                                {artist.imageUrl ? (
                                  <img
                                    src={artist.imageUrl}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <span className="font-[family:var(--font-exo-2)] text-sm font-black text-white/80">
                                    {artist.name.slice(0, 1).toUpperCase()}
                                  </span>
                                )}
                              </span>

                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[11px] font-black text-white">
                                  {artist.name}
                                </span>
                                <span className="mt-0.5 block text-[7px] font-semibold text-white/28">
                                  Voir les morceaux
                                </span>
                              </span>

                              <span className="text-[14px] text-white/20">›</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="px-3 py-3 text-[9px] font-bold text-white/30">
                          Aucun artiste commençant par « {search.trim()} »
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="text-[7px] font-semibold leading-3 text-white/28">
                    Les suggestions d’artistes n’utilisent aucun quota YouTube.
                  </p>
                  {search.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setResults([]);
                        setSearchInsight(null);
                        setMobileSearchError("");
                        setActiveSearchCategory(null);
                      }}
                      className="shrink-0 text-[7px] font-black text-white/35"
                    >
                      Effacer
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Catégories rapides */}
              <div data-mixparty-horizontal-scroll="true" className="no-scrollbar flex gap-2 overflow-x-auto pb-0.5">
                {[
                  { label: "🔥 Hits", query: "hits france" },
                  { label: "🎤 Rap FR", query: "rap français" },
                  { label: "💿 2000", query: "hits années 2000" },
                  { label: "🌍 Afro", query: "afro hits" },
                  { label: "✨ Pop", query: "pop hits" },
                  { label: "🕺 Dance", query: "dance party hits" },
                  { label: "🌿 Reggae", query: "reggae hits" },
                  { label: "🇫🇷 Français", query: "chansons françaises populaires" },
                ].map((category, index) => {
                  const normalizedCategoryLabel = category.label.replace(/^[^A-Za-zÀ-ÿ0-9]+\s*/u, "");
                  const categoryActive =
                    activeSearchCategory === normalizedCategoryLabel;

                  return (
                    <button
                      key={category.label}
                      type="button"
                      onClick={() =>
                        void searchYoutube(category.query, {
                          updateInput: false,
                          categoryLabel: normalizedCategoryLabel,
                        })
                      }
                      className={`shrink-0 rounded-full border px-4 py-2.5 text-[10px] font-black transition ${
                        categoryActive
                          ? "border-fuchsia-200/45 bg-[linear-gradient(135deg,rgba(124,58,237,.95),rgba(236,72,153,.92)_55%,rgba(249,115,22,.88))] text-white shadow-[0_0_0_1px_rgba(255,255,255,.05),0_0_22px_rgba(236,72,153,.24)]"
                          : index === 0
                            ? "border-orange-300/25 bg-[linear-gradient(135deg,rgba(236,72,153,.15),rgba(249,115,22,.12))] text-orange-100"
                            : "border-white/[0.08] bg-white/[0.035] text-white/58"
                      }`}
                      aria-pressed={categoryActive}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {categoryActive ? (
                          <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,.9)]" />
                        ) : null}
                        {category.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Suggestions d'artistes */}
              {search.trim().length === 0 ? (
                <div className="rounded-[24px] border border-white/[0.07] bg-[#0a0912]/86 p-3.5">
                  {(() => {
                    const categoryArtists = activeSearchCategory
                      ? Array.from(
                          new Map(
                            results
                              .filter(
                                (video) =>
                                  isUsableDisplayedArtistName(video?.artistName) &&
                                  !isCompilationLikeDisplayedResult(video),
                              )
                              .map((video) => [
                                String(video.artistName).trim().toLowerCase(),
                                {
                                  id: `category:${String(video.artistName).trim().toLowerCase()}`,
                                  name: String(video.artistName).trim(),
                                  imageUrl: video.thumbnail,
                                  source: "MUSICBRAIN" as const,
                                },
                              ]),
                          ).values(),
                        ).slice(0, 10)
                      : [];

                    const displayedArtists = activeSearchCategory
                      ? categoryArtists
                      : artistSuggestions;

                    return (
                      <>
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-[family:var(--font-exo-2)] text-sm font-black text-white">
                              {activeSearchCategory
                                ? `Artistes · ${activeSearchCategory}`
                                : "Suggestions d’artistes"}
                            </p>
                            <p className="mt-0.5 text-[7px] font-semibold text-emerald-300/55">
                              {activeSearchCategory
                                ? "Artistes présents dans cette sélection"
                                : "MusicBrain + MusicBrainz · 0 quota YouTube"}
                            </p>
                          </div>
                          {artistSuggestionsLoading && !activeSearchCategory ? (
                            <span className="text-[7px] font-black text-white/25">
                              Recherche…
                            </span>
                          ) : null}
                        </div>

                        {displayedArtists.length > 0 ? (
                          <div data-mixparty-horizontal-scroll="true" className="no-scrollbar mt-3 flex gap-3 overflow-x-auto pb-1">
                            {displayedArtists.map((artist, index) => (
                              <button
                                key={artist.id}
                                type="button"
                                onClick={() => searchArtistFromSuggestion(artist.name)}
                                className="w-[70px] shrink-0 text-center"
                              >
                                <span className="relative mx-auto grid h-[58px] w-[58px] place-items-center overflow-hidden rounded-full border border-fuchsia-300/25 bg-[linear-gradient(145deg,rgba(124,58,237,.30),rgba(236,72,153,.20),rgba(249,115,22,.18))] shadow-[0_0_18px_rgba(217,70,239,.08)]">
                                  {artist.imageUrl ? (
                                    <img
                                      src={artist.imageUrl}
                                      alt=""
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <span className="font-[family:var(--font-exo-2)] text-lg font-black text-white/80">
                                      {artist.name.slice(0, 1).toUpperCase()}
                                    </span>
                                  )}
                                </span>
                                <span className="mt-1.5 block truncate text-[8px] font-black text-white/65">
                                  {artist.name}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-3 rounded-[16px] border border-dashed border-white/[0.08] bg-black/15 px-3 py-4 text-center">
                            <p className="text-[9px] font-bold text-white/32">
                              {artistSuggestionsLoading
                                ? "MusicBrain cherche les artistes…"
                                : "Les artistes apparaîtront ici."}
                            </p>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              ) : null}

              {/* Résultats */}
              {searching ? (
                <div className="rounded-[22px] border border-fuchsia-300/[0.10] bg-[linear-gradient(145deg,rgba(124,58,237,.07),rgba(236,72,153,.035),rgba(255,255,255,.02))] p-3.5">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-fuchsia-400 opacity-45" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-fuchsia-400" />
                    </span>
                    <p className="text-[9px] font-black text-white/55">
                      MixParty cherche les meilleurs résultats…
                    </p>
                  </div>
                  <div className="mt-3 space-y-2">
                    {[0, 1, 2].map((item) => (
                      <div key={item} className="flex items-center gap-2.5 rounded-[15px] border border-white/[0.05] bg-black/10 p-2">
                        <div className="h-11 w-11 shrink-0 animate-pulse rounded-[11px] bg-white/[0.06]" />
                        <div className="min-w-0 flex-1">
                          <div className="h-2.5 w-3/4 animate-pulse rounded-full bg-white/[0.07]" />
                          <div className="mt-2 h-2 w-1/2 animate-pulse rounded-full bg-white/[0.04]" />
                        </div>
                        <div className="h-8 w-16 animate-pulse rounded-full bg-fuchsia-500/[0.07]" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : mobileSearchError ? (
                <div className="rounded-[20px] border border-orange-300/[0.12] bg-orange-500/[0.045] px-4 py-4">
                  <div className="flex items-start gap-3">
                    <span className="grid h-9 w-9 shrink-0 place-items-center rounded-[13px] border border-orange-300/15 bg-orange-400/[0.08] text-orange-200">
                      <Search className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[10px] font-black text-white/65">Pas de résultat pour l’instant</p>
                      <p className="mt-1 text-[8px] font-semibold leading-4 text-white/32">{mobileSearchError}</p>
                    </div>
                  </div>
                </div>
              ) : results.length > 0 ? (
                <div className="rounded-[24px] border border-white/[0.07] bg-[#0a0912]/88 p-3">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="font-[family:var(--font-exo-2)] text-sm font-black text-white">
                      Résultats
                    </h3>
                    <span className="text-[7px] font-black text-white/24">
                      {results.length} morceau{results.length > 1 ? "x" : ""}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {results.map((video) => {
                      const alreadyAdded =
                        party.currentSong?.videoId === video.id ||
                        (party.songs || []).some(
                          (song) => !song.played && song.videoId === video.id,
                        );
                      const justAdded = recentlyAddedVideoId === video.id;

                      return (
                      <div
                        key={`mobile-search-result-${video.id}`}
                        className={`flex items-center gap-2.5 rounded-[17px] border p-2 transition ${
                          alreadyAdded || justAdded
                            ? "border-emerald-300/[0.12] bg-emerald-500/[0.035]"
                            : "border-white/[0.06] bg-white/[0.025]"
                        }`}
                      >
                        <img
                          src={video.thumbnail}
                          alt=""
                          className="h-12 w-12 shrink-0 rounded-[12px] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[11px] font-black text-white">
                            {video.title}
                          </p>
                          <p className="mt-0.5 truncate text-[8px] font-semibold text-white/34">
                            {video.artistName || video.channelTitle || "Artiste"}
                          </p>
                        </div>
                        {video.durationSeconds ? (
                          <span className="shrink-0 text-[7.5px] font-black tabular-nums text-white/30">
                            {formatPlaybackTime(video.durationSeconds)}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void addYoutubeSong(video)}
                          disabled={alreadyAdded || justAdded || addingVideoId === video.id}
                          className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-[8px] font-black transition disabled:cursor-default ${
                            alreadyAdded || justAdded
                              ? "border-emerald-300/20 bg-emerald-500/[0.08] text-emerald-200"
                              : "border-pink-300/25 bg-[linear-gradient(135deg,rgba(236,72,153,.13),rgba(249,115,22,.09))] text-white disabled:opacity-45"
                          }`}
                        >
                          {alreadyAdded || justAdded ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          {alreadyAdded || justAdded
                            ? "Dans la file"
                            : addingVideoId === video.id
                              ? "Ajout…"
                              : "Ajouter"}
                        </button>
                      </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* PartyBrain suggestions */}
              {loadingSuggestions && suggestions.length === 0 ? (
                <div className="rounded-[22px] border border-fuchsia-300/[0.10] bg-fuchsia-500/[0.035] p-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-[15px] border border-fuchsia-300/15 bg-fuchsia-500/[0.08]">
                      <Bot className="h-4 w-4 animate-pulse text-fuchsia-200" />
                    </span>
                    <div>
                      <p className="text-[10px] font-black text-white/58">PartyBrain analyse l’ambiance…</p>
                      <p className="mt-0.5 text-[7px] font-semibold text-white/28">Suggestions adaptées à la soirée en cours</p>
                    </div>
                  </div>
                </div>
              ) : suggestions.length > 0 ? (
                <div className="overflow-hidden rounded-[22px] border border-fuchsia-300/[0.12] bg-[radial-gradient(circle_at_0%_50%,rgba(168,85,247,.16),transparent_38%),linear-gradient(135deg,rgba(28,14,43,.94),rgba(11,9,20,.97))] p-3 shadow-[0_12px_32px_rgba(0,0,0,.20)]">
                  <div className="flex items-center gap-3">
                    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] border border-fuchsia-300/20 bg-fuchsia-500/[0.10] text-fuchsia-200">
                      <Bot className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-[family:var(--font-exo-2)] text-sm font-black text-white">
                          PartyBrain
                        </h3>
                        <span className="rounded-full border border-fuchsia-300/15 bg-fuchsia-500/[0.10] px-2 py-0.5 text-[6px] font-black uppercase tracking-[.12em] text-fuchsia-200">
                          AI
                        </span>
                      </div>
                      <p className="mt-0.5 text-[8px] leading-3 text-white/34">
                        Selon l’ambiance actuelle.
                      </p>
                    </div>
                  </div>

                  <div className="no-scrollbar mt-2.5 flex gap-2 overflow-x-auto pb-0.5">
                    {suggestions.slice(0, 3).map((video) => (
                      <div
                        key={`mobile-search-partybrain-${video.id}`}
                        className="flex min-w-[210px] items-center gap-2 rounded-[14px] border border-white/[0.06] bg-black/15 p-2"
                      >
                        <img
                          src={video.thumbnail}
                          alt=""
                          className="h-10 w-10 shrink-0 rounded-[11px] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[10px] font-black text-white">
                            {video.title}
                          </p>
                          <p className="mt-0.5 truncate text-[7.5px] font-semibold text-white/32">
                            {video.artistName || video.channelTitle || "MixParty"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void addYoutubeSong(video, "partybrain_suggestion")}
                          disabled={addingVideoId === video.id}
                          className="grid h-9 w-9 shrink-0 place-items-center rounded-full border border-orange-300/25 bg-[linear-gradient(135deg,rgba(236,72,153,.14),rgba(249,115,22,.12))] text-orange-100 disabled:opacity-40"
                          aria-label={`Ajouter ${video.title}`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}


              <div className="flex items-start gap-2.5 rounded-[18px] border border-violet-300/[0.08] bg-violet-500/[0.035] px-3 py-3">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
                <p className="text-[8px] leading-4 text-white/35">
                  Les recherches d’artistes sont servies par MusicBrain. YouTube reste seulement le secours ciblé pour trouver un morceau absent du catalogue connu.
                </p>
              </div>
            </section>


            {!karaokeMode ? (
              <section
                className="desktop-unified-search hidden space-y-5 md:block"
                aria-label="Rechercher une musique"
              >
                <div className="mb-1 flex items-end justify-between gap-4 px-1">
                  <div>
                    <p className="text-xs font-black uppercase tracking-[0.2em] text-fuchsia-300">
                      Recherche & inspiration
                    </p>
                    <h2 className="mt-1 text-2xl font-black text-white">
                      Ajoute la prochaine musique
                    </h2>
                  </div>
                  <span className="rounded-full border border-emerald-300/10 bg-emerald-500/[0.05] px-3 py-1.5 text-[16px] font-black uppercase tracking-[.12em] text-emerald-300">
                    MusicBrain
                  </span>
                </div>
              {/* Recherche */}
              <div className="rounded-[28px] border border-white/[0.08] bg-[radial-gradient(circle_at_100%_0%,rgba(236,72,153,.10),transparent_34%),linear-gradient(145deg,rgba(17,11,29,.96),rgba(8,7,14,.98))] p-5 shadow-[0_20px_60px_rgba(0,0,0,.28)] xl:p-6">
                <div className="flex items-center justify-between gap-3">
                  <div>
                    <p className="text-[16px] font-black uppercase tracking-[.17em] text-fuchsia-300">
                      Ajouter un morceau
                    </p>
                    <h2 className="mt-1 font-[family:var(--font-exo-2)] text-2xl font-black text-white">
                      Trouve le son parfait
                    </h2>
                  </div>
                  <span className="rounded-full border border-emerald-300/10 bg-emerald-500/[0.05] px-2.5 py-1 text-[15px] font-black text-emerald-300">
                    MusicBrain
                  </span>
                </div>

                <div className="relative mt-3">
                  <Search className="pointer-events-none absolute left-5 top-1/2 h-5 w-5 -translate-y-1/2 text-white/30" />
                  <input
                    value={search}
                    onChange={(event) => {
                      setSearch(event.target.value);
                      setActiveSearchCategory(null);
                    }}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") {
                        void searchYoutube();
                      }
                    }}
                    placeholder="Rechercher un titre ou un artiste"
                    autoComplete="off"
                    className="h-16 w-full rounded-[20px] border border-white/[0.09] bg-black/25 pl-14 pr-16 text-[17px] font-semibold text-white outline-none placeholder:text-white/25 focus:border-fuchsia-300/35"
                  />
                  <button
                    type="button"
                    onClick={() => void searchYoutube()}
                    disabled={!search.trim() || searching}
                    className="absolute right-2 top-1/2 grid h-12 w-12 -translate-y-1/2 place-items-center rounded-[13px] border border-fuchsia-300/15 bg-fuchsia-500/[0.10] text-fuchsia-200 disabled:opacity-30"
                    aria-label="Rechercher"
                  >
                    <Search className={`h-4 w-4 ${searching ? "animate-pulse" : ""}`} />
                  </button>

                  {search.trim().length >= 1 ? (
                    <div className="absolute left-0 right-0 top-[54px] z-40 overflow-hidden rounded-[18px] border border-fuchsia-300/[0.14] bg-[#0b0914]/[0.985] shadow-[0_18px_50px_rgba(0,0,0,.52)] backdrop-blur-xl">
                      <div className="flex items-center justify-between border-b border-white/[0.06] px-3 py-2">
                        <span className="text-[15px] font-black uppercase tracking-[.13em] text-fuchsia-300">
                          Artistes
                        </span>
                        <span className="text-[15px] font-bold text-emerald-300/55">
                          MusicBrain · 0 quota YouTube
                        </span>
                      </div>

                      {artistSuggestionsLoading ? (
                        <div className="px-3 py-3 text-[16px] font-bold text-white/35">
                          Recherche d’artistes…
                        </div>
                      ) : artistSuggestions.length > 0 ? (
                        <div className="max-h-[250px] overflow-y-auto p-1.5">
                          {artistSuggestions.slice(0, 8).map((artist) => (
                            <button
                              key={`artist-autocomplete-${artist.id}`}
                              type="button"
                              onClick={() => void searchYoutube(artist.name)}
                              className="flex w-full items-center gap-2.5 rounded-[13px] px-2 py-2 text-left active:bg-white/[0.06]"
                            >
                              <span className="grid h-16 w-16 shrink-0 place-items-center overflow-hidden rounded-full border border-fuchsia-300/20 bg-[linear-gradient(145deg,rgba(124,58,237,.28),rgba(236,72,153,.18))]">
                                {artist.imageUrl ? (
                                  <img
                                    src={artist.imageUrl}
                                    alt=""
                                    className="h-full w-full object-cover"
                                  />
                                ) : (
                                  <span className="font-[family:var(--font-exo-2)] text-sm font-black text-white/80">
                                    {artist.name.slice(0, 1).toUpperCase()}
                                  </span>
                                )}
                              </span>

                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[16px] font-black text-white">
                                  {artist.name}
                                </span>
                                <span className="mt-0.5 block text-[15px] font-semibold text-white/28">
                                  Voir les morceaux
                                </span>
                              </span>

                              <span className="text-[16px] text-white/20">›</span>
                            </button>
                          ))}
                        </div>
                      ) : (
                        <div className="px-3 py-3 text-[16px] font-bold text-white/30">
                          Aucun artiste commençant par « {search.trim()} »
                        </div>
                      )}
                    </div>
                  ) : null}
                </div>

                <div className="mt-2 flex items-center justify-between gap-2">
                  <p className="text-[15px] font-semibold leading-3 text-white/28">
                    Les suggestions d’artistes n’utilisent aucun quota YouTube.
                  </p>
                  {search.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setSearch("");
                        setResults([]);
                        setSearchInsight(null);
                        setMobileSearchError("");
                        setActiveSearchCategory(null);
                      }}
                      className="shrink-0 text-[15px] font-black text-white/35"
                    >
                      Effacer
                    </button>
                  ) : null}
                </div>
              </div>

              {/* Catégories rapides */}
              <div data-mixparty-horizontal-scroll="true" className="no-scrollbar flex gap-3 overflow-x-auto pb-1">
                {[
                  { label: "🔥 Hits", query: "hits france" },
                  { label: "🎤 Rap FR", query: "rap français" },
                  { label: "💿 2000", query: "hits années 2000" },
                  { label: "🌍 Afro", query: "afro hits" },
                  { label: "✨ Pop", query: "pop hits" },
                  { label: "🕺 Dance", query: "dance party hits" },
                  { label: "🌿 Reggae", query: "reggae hits" },
                  { label: "🇫🇷 Français", query: "chansons françaises populaires" },
                ].map((category, index) => {
                  const normalizedCategoryLabel = category.label.replace(/^[^A-Za-zÀ-ÿ0-9]+\s*/u, "");
                  const categoryActive =
                    activeSearchCategory === normalizedCategoryLabel;

                  return (
                    <button
                      key={category.label}
                      type="button"
                      onClick={() =>
                        void searchYoutube(category.query, {
                          updateInput: false,
                          categoryLabel: normalizedCategoryLabel,
                        })
                      }
                      className={`shrink-0 rounded-full border px-5 py-3 text-[15px] font-black transition ${
                        categoryActive
                          ? "border-fuchsia-200/45 bg-[linear-gradient(135deg,rgba(124,58,237,.95),rgba(236,72,153,.92)_55%,rgba(249,115,22,.88))] text-white shadow-[0_0_0_1px_rgba(255,255,255,.05),0_0_22px_rgba(236,72,153,.24)]"
                          : index === 0
                            ? "border-orange-300/25 bg-[linear-gradient(135deg,rgba(236,72,153,.15),rgba(249,115,22,.12))] text-orange-100"
                            : "border-white/[0.08] bg-white/[0.035] text-white/58"
                      }`}
                      aria-pressed={categoryActive}
                    >
                      <span className="inline-flex items-center gap-1.5">
                        {categoryActive ? (
                          <span className="h-1.5 w-1.5 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,.9)]" />
                        ) : null}
                        {category.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Suggestions d'artistes */}
              {search.trim().length === 0 ? (
                <div className="rounded-[24px] border border-white/[0.07] bg-[#0a0912]/86 p-3.5">
                  {(() => {
                    const categoryArtists = activeSearchCategory
                      ? Array.from(
                          new Map(
                            results
                              .filter(
                                (video) =>
                                  isUsableDisplayedArtistName(video?.artistName) &&
                                  !isCompilationLikeDisplayedResult(video),
                              )
                              .map((video) => [
                                String(video.artistName).trim().toLowerCase(),
                                {
                                  id: `category:${String(video.artistName).trim().toLowerCase()}`,
                                  name: String(video.artistName).trim(),
                                  imageUrl: video.thumbnail,
                                  source: "MUSICBRAIN" as const,
                                },
                              ]),
                          ).values(),
                        ).slice(0, 10)
                      : [];

                    const displayedArtists = activeSearchCategory
                      ? categoryArtists
                      : artistSuggestions;

                    return (
                      <>
                        <div className="flex items-center justify-between gap-3">
                          <div>
                            <p className="font-[family:var(--font-exo-2)] text-sm font-black text-white">
                              {activeSearchCategory
                                ? `Artistes · ${activeSearchCategory}`
                                : "Suggestions d’artistes"}
                            </p>
                            <p className="mt-0.5 text-[15px] font-semibold text-emerald-300/55">
                              {activeSearchCategory
                                ? "Artistes présents dans cette sélection"
                                : "MusicBrain + MusicBrainz · 0 quota YouTube"}
                            </p>
                          </div>
                          {artistSuggestionsLoading && !activeSearchCategory ? (
                            <span className="text-[15px] font-black text-white/25">
                              Recherche…
                            </span>
                          ) : null}
                        </div>

                        {displayedArtists.length > 0 ? (
                          <div data-mixparty-horizontal-scroll="true" className="no-scrollbar mt-4 flex gap-4 overflow-x-auto pb-2">
                            {displayedArtists.map((artist, index) => (
                              <button
                                key={artist.id}
                                type="button"
                                onClick={() => void searchYoutube(artist.name)}
                                className="w-[70px] shrink-0 text-center"
                              >
                                <span className="relative mx-auto grid h-[58px] w-[58px] place-items-center overflow-hidden rounded-full border border-fuchsia-300/25 bg-[linear-gradient(145deg,rgba(124,58,237,.30),rgba(236,72,153,.20),rgba(249,115,22,.18))] shadow-[0_0_18px_rgba(217,70,239,.08)]">
                                  {artist.imageUrl ? (
                                    <img
                                      src={artist.imageUrl}
                                      alt=""
                                      className="h-full w-full object-cover"
                                    />
                                  ) : (
                                    <span className="font-[family:var(--font-exo-2)] text-lg font-black text-white/80">
                                      {artist.name.slice(0, 1).toUpperCase()}
                                    </span>
                                  )}
                                  {index < 3 && !activeSearchCategory ? (
                                    <span className="absolute bottom-0 right-0 grid h-4 w-4 place-items-center rounded-full border border-[#0a0912] bg-fuchsia-500 text-[5px] font-black text-white">
                                      {index + 1}
                                    </span>
                                  ) : null}
                                </span>
                                <span className="mt-1.5 block truncate text-[16px] font-black text-white/65">
                                  {artist.name}
                                </span>
                              </button>
                            ))}
                          </div>
                        ) : (
                          <div className="mt-3 rounded-[16px] border border-dashed border-white/[0.08] bg-black/15 px-3 py-4 text-center">
                            <p className="text-[16px] font-bold text-white/32">
                              {artistSuggestionsLoading
                                ? "MusicBrain cherche les artistes…"
                                : "Les artistes apparaîtront ici."}
                            </p>
                          </div>
                        )}
                      </>
                    );
                  })()}
                </div>
              ) : null}

              {/* Résultats */}
              {searching ? (
                <div className="rounded-[22px] border border-fuchsia-300/[0.10] bg-[linear-gradient(145deg,rgba(124,58,237,.07),rgba(236,72,153,.035),rgba(255,255,255,.02))] p-3.5">
                  <div className="flex items-center gap-2">
                    <span className="relative flex h-2 w-2">
                      <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-fuchsia-400 opacity-45" />
                      <span className="relative inline-flex h-2 w-2 rounded-full bg-fuchsia-400" />
                    </span>
                    <p className="text-[16px] font-black text-white/55">
                      MixParty cherche les meilleurs résultats…
                    </p>
                  </div>
                  <div className="mt-3 space-y-2">
                    {[0, 1, 2].map((item) => (
                      <div key={item} className="flex items-center gap-2.5 rounded-[15px] border border-white/[0.05] bg-black/10 p-2">
                        <div className="h-14 w-14 shrink-0 animate-pulse rounded-[11px] bg-white/[0.06]" />
                        <div className="min-w-0 flex-1">
                          <div className="h-2.5 w-3/4 animate-pulse rounded-full bg-white/[0.07]" />
                          <div className="mt-2 h-2 w-1/2 animate-pulse rounded-full bg-white/[0.04]" />
                        </div>
                        <div className="h-8 w-16 animate-pulse rounded-full bg-fuchsia-500/[0.07]" />
                      </div>
                    ))}
                  </div>
                </div>
              ) : mobileSearchError ? (
                <div className="rounded-[20px] border border-orange-300/[0.12] bg-orange-500/[0.045] px-4 py-4">
                  <div className="flex items-start gap-3">
                    <span className="grid h-16 w-16 shrink-0 place-items-center rounded-[13px] border border-orange-300/15 bg-orange-400/[0.08] text-orange-200">
                      <Search className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <p className="text-[15px] font-black text-white/65">Pas de résultat pour l’instant</p>
                      <p className="mt-1 text-[16px] font-semibold leading-4 text-white/32">{mobileSearchError}</p>
                    </div>
                  </div>
                </div>
              ) : results.length > 0 ? (
                <div className="rounded-[24px] border border-white/[0.07] bg-[#0a0912]/88 p-3">
                  <div className="mb-2.5 flex items-center justify-between">
                    <h3 className="font-[family:var(--font-exo-2)] text-sm font-black text-white">
                      Résultats
                    </h3>
                    <span className="text-[15px] font-black text-white/24">
                      {results.length} morceau{results.length > 1 ? "x" : ""}
                    </span>
                  </div>

                  <div className="space-y-2">
                    {results.map((video) => {
                      const alreadyAdded =
                        party.currentSong?.videoId === video.id ||
                        (party.songs || []).some(
                          (song) => !song.played && song.videoId === video.id,
                        );
                      const justAdded = recentlyAddedVideoId === video.id;

                      return (
                      <div
                        key={`mobile-search-result-${video.id}`}
                        className={`flex items-center gap-2.5 rounded-[17px] border p-2 transition ${
                          alreadyAdded || justAdded
                            ? "border-emerald-300/[0.12] bg-emerald-500/[0.035]"
                            : "border-white/[0.06] bg-white/[0.025]"
                        }`}
                      >
                        <img
                          src={video.thumbnail}
                          alt=""
                          className="h-16 w-16 shrink-0 rounded-[12px] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[16px] font-black text-white">
                            {video.title}
                          </p>
                          <p className="mt-0.5 truncate text-[16px] font-semibold text-white/34">
                            {video.artistName || video.channelTitle || "Artiste"}
                          </p>
                        </div>
                        {video.durationSeconds ? (
                          <span className="shrink-0 text-[7.5px] font-black tabular-nums text-white/30">
                            {formatPlaybackTime(video.durationSeconds)}
                          </span>
                        ) : null}
                        <button
                          type="button"
                          onClick={() => void addYoutubeSong(video)}
                          disabled={alreadyAdded || justAdded || addingVideoId === video.id}
                          className={`inline-flex h-9 shrink-0 items-center gap-1 rounded-full border px-3 text-[16px] font-black transition disabled:cursor-default ${
                            alreadyAdded || justAdded
                              ? "border-emerald-300/20 bg-emerald-500/[0.08] text-emerald-200"
                              : "border-pink-300/25 bg-[linear-gradient(135deg,rgba(236,72,153,.13),rgba(249,115,22,.09))] text-white disabled:opacity-45"
                          }`}
                        >
                          {alreadyAdded || justAdded ? (
                            <Check className="h-3.5 w-3.5" />
                          ) : (
                            <Plus className="h-3.5 w-3.5" />
                          )}
                          {alreadyAdded || justAdded
                            ? "Dans la file"
                            : addingVideoId === video.id
                              ? "Ajout…"
                              : "Ajouter"}
                        </button>
                      </div>
                      );
                    })}
                  </div>
                </div>
              ) : null}

              {/* PartyBrain suggestions */}
              {loadingSuggestions && suggestions.length === 0 ? (
                <div className="rounded-[22px] border border-fuchsia-300/[0.10] bg-fuchsia-500/[0.035] p-3">
                  <div className="flex items-center gap-3">
                    <span className="grid h-10 w-10 place-items-center rounded-[15px] border border-fuchsia-300/15 bg-fuchsia-500/[0.08]">
                      <Bot className="h-4 w-4 animate-pulse text-fuchsia-200" />
                    </span>
                    <div>
                      <p className="text-[15px] font-black text-white/58">PartyBrain analyse l’ambiance…</p>
                      <p className="mt-0.5 text-[15px] font-semibold text-white/28">Suggestions adaptées à la soirée en cours</p>
                    </div>
                  </div>
                </div>
              ) : suggestions.length > 0 ? (
                <div className="overflow-hidden rounded-[22px] border border-fuchsia-300/[0.12] bg-[radial-gradient(circle_at_0%_50%,rgba(168,85,247,.16),transparent_38%),linear-gradient(135deg,rgba(28,14,43,.94),rgba(11,9,20,.97))] p-3 shadow-[0_12px_32px_rgba(0,0,0,.20)]">
                  <div className="flex items-center gap-3">
                    <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[16px] border border-fuchsia-300/20 bg-fuchsia-500/[0.10] text-fuchsia-200">
                      <Bot className="h-5 w-5" />
                    </span>
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-[family:var(--font-exo-2)] text-sm font-black text-white">
                          PartyBrain
                        </h3>
                        <span className="rounded-full border border-fuchsia-300/15 bg-fuchsia-500/[0.10] px-2 py-0.5 text-[6px] font-black uppercase tracking-[.12em] text-fuchsia-200">
                          AI
                        </span>
                      </div>
                      <p className="mt-0.5 text-[16px] leading-3 text-white/34">
                        Selon l’ambiance actuelle.
                      </p>
                    </div>
                  </div>

                  <div className="no-scrollbar mt-4 flex gap-4 overflow-x-auto pb-2">
                    {suggestions.slice(0, 3).map((video) => (
                      <div
                        key={`mobile-search-partybrain-${video.id}`}
                        className="flex min-w-[210px] items-center gap-2 rounded-[14px] border border-white/[0.06] bg-black/15 p-2"
                      >
                        <img
                          src={video.thumbnail}
                          alt=""
                          className="h-16 w-16 shrink-0 rounded-[11px] object-cover"
                        />
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-[15px] font-black text-white">
                            {video.title}
                          </p>
                          <p className="mt-0.5 truncate text-[7.5px] font-semibold text-white/32">
                            {video.artistName || video.channelTitle || "MixParty"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void addYoutubeSong(video, "partybrain_suggestion")}
                          disabled={addingVideoId === video.id}
                          className="grid h-16 w-16 shrink-0 place-items-center rounded-full border border-orange-300/25 bg-[linear-gradient(135deg,rgba(236,72,153,.14),rgba(249,115,22,.12))] text-orange-100 disabled:opacity-40"
                          aria-label={`Ajouter ${video.title}`}
                        >
                          <Plus className="h-4 w-4" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}


              <div className="flex items-start gap-2.5 rounded-[18px] border border-violet-300/[0.08] bg-violet-500/[0.035] px-3 py-3">
                <Sparkles className="mt-0.5 h-4 w-4 shrink-0 text-violet-300" />
                <p className="text-[16px] leading-4 text-white/35">
                  Les recherches d’artistes sont servies par MusicBrain. YouTube reste seulement le secours ciblé pour trouver un morceau absent du catalogue connu.
                </p>
              </div>
              </section>
            ) : null}

<section className={`${karaokeMode ? "hidden md:block" : "hidden"} premium-glass-card rounded-[24px] border border-white/10 bg-white/[0.045] p-3 backdrop-blur-xl sm:p-6 md:rounded-[30px]`}>

              <div className="mb-5 flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
                <div>
                  <p className={`text-xs font-bold uppercase tracking-[0.2em] ${karaokeMode ? "text-fuchsia-300" : "text-pink-400"}`}>
                    {karaokeMode ? "Mode Karaoké" : "Ajouter un morceau"}
                  </p>

                  <h2 className="mt-1 text-2xl font-black">
                    {karaokeMode ? "Catalogue Karaoké" : "Recherche YouTube"}
                  </h2>

                  <p className="mt-2 max-w-2xl text-sm leading-6 text-white/40">
                    {karaokeMode
                      ? "Seuls les morceaux déjà validés avec des paroles synchronisées LRCLIB sont proposés."
                      : "Recherche libre dans le catalogue musical MixParty."}
                  </p>
                </div>

                <div className="hidden flex-wrap gap-2 md:flex">
                  {KARAOKE_ENABLED ? (
                    <button
                      type="button"
                      onClick={karaokeMode ? deactivateKaraokeMode : activateKaraokeMode}
                      className={`inline-flex items-center gap-2 rounded-2xl border px-4 py-3 text-xs font-black transition ${
                        karaokeMode
                          ? "border-white/10 bg-white/[0.06] text-white/70 hover:bg-white/[0.10]"
                          : "border-fuchsia-300/25 bg-gradient-to-r from-fuchsia-500/15 to-purple-500/15 text-fuchsia-100 shadow-[0_0_32px_rgba(217,70,239,.10)] hover:border-fuchsia-300/40"
                      }`}
                    >
                      <Mic2 className="h-4 w-4" />
                      {karaokeMode ? "Revenir au mode normal" : "Karaoké"}
                    </button>
                  ) : null}

                  {KARAOKE_ENABLED && karaokeMode ? (
                    <button
                      type="button"
                      onClick={openKaraokeScreen}
                      className="inline-flex items-center gap-2 rounded-2xl border border-cyan-300/20 bg-cyan-500/10 px-4 py-3 text-xs font-black text-cyan-100 transition hover:bg-cyan-500/15"
                    >
                      <Expand className="h-4 w-4" />
                      Ouvrir l’écran Karaoké
                    </button>
                  ) : null}
                </div>
              </div>

              {karaokeMode ? (
                <>
                  <div className="rounded-[22px] border border-fuchsia-300/15 bg-gradient-to-br from-fuchsia-500/[0.08] via-purple-500/[0.05] to-cyan-500/[0.04] p-4">
                    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                      <div className="relative flex-1">
                        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/30" />
                        <input
                          value={karaokeCatalogSearch}
                          onChange={(e) => setKaraokeCatalogSearch(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              setKaraokeDebouncedSearch(karaokeCatalogSearch.trim());
                            }
                          }}
                          placeholder="Filtrer le catalogue : artiste, titre..."
                          className="w-full rounded-2xl border border-white/10 bg-black/25 py-4 pl-12 pr-4 outline-none transition placeholder:text-white/25 focus:border-fuchsia-400/50 focus:bg-black/35"
                        />
                      </div>

                      <button
                        type="button"
                        onClick={() => setKaraokeDebouncedSearch(karaokeCatalogSearch.trim())}
                        disabled={karaokeCatalogLoading}
                        className="party-action party-action--purple group rounded-2xl px-7 py-4 disabled:opacity-50"
                      >
                        <span className="party-action__shine" aria-hidden="true" />
                        <span className="party-action__content flex items-center justify-center gap-2">
                          <Search className={`h-4 w-4 ${karaokeCatalogLoading ? "animate-spin" : ""}`} />
                          {karaokeCatalogLoading ? "Chargement…" : "Filtrer"}
                        </span>
                      </button>
                    </div>

                    <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs font-bold">
                      <span className="text-fuchsia-100/70">
                        {karaokeCatalog
                          ? `${karaokeUniqueSongCount} morceau${karaokeUniqueSongCount > 1 ? "x" : ""} uniques prêts pour le karaoké`
                          : "Chargement du catalogue validé…"}
                      </span>

                      {karaokeCatalogSearch.trim() ? (
                        <button
                          type="button"
                          onClick={() => {
                            setKaraokeCatalogSearch("");
                            setKaraokeDebouncedSearch("");
                            setKaraokeLetterFilter("ALL");
                          }}
                          className="text-white/40 transition hover:text-white/75"
                        >
                          Afficher tout le catalogue
                        </button>
                      ) : null}
                    </div>
                  </div>

                  {renderKaraokeArtistFolders()}
                </>
              ) : (
                <>
                  <div className="flex flex-col gap-3 sm:flex-row">

                    <div className="relative flex-1">

                      <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-white/30" />

                      <input
                        value={search}
                        onChange={(e) => setSearch(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            searchYoutube();
                          }
                        }}
                        placeholder="Titre, artiste..."
                        className="w-full rounded-2xl border border-white/10 bg-black/25 py-4 pl-12 pr-4 outline-none transition placeholder:text-white/25 focus:border-purple-400/50 focus:bg-black/35"
                      />

                    </div>

                    <button
                      onClick={() => void searchYoutube()}
                      className="party-action party-action--purple group rounded-2xl px-7 py-4"
                    >
                      <span className="party-action__shine" aria-hidden="true" />
                      <span className="party-action__content flex items-center justify-center gap-2">
                        <span className={`party-action__icon ${searching ? "party-action__icon--spin" : ""}`}><Search className="h-4 w-4" /></span>
                        {searching ? "Recherche…" : "Rechercher"}
                      </span>
                    </button>

                  </div>

                  {searchInsight && (
                    <div className="mt-5 rounded-[22px] border border-cyan-300/15 bg-gradient-to-br from-cyan-400/[0.08] via-purple-500/[0.06] to-transparent p-4 shadow-[0_18px_55px_rgba(34,211,238,0.08)]">
                      <div className="flex items-start gap-3">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-cyan-300/20 bg-cyan-300/10 text-cyan-200">
                          <Bot className="h-5 w-5" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-[10px] font-black uppercase tracking-[0.2em] text-cyan-300">PartyBrain Intelligence</p>
                          <p className="mt-1 text-sm font-bold leading-6 text-white/85">💡 {searchInsight.message}</p>
                          {searchInsight.hourMessage && <p className="mt-1 text-xs leading-5 text-white/45">🕒 {searchInsight.hourMessage}</p>}
                          <p className="mt-2 text-[10px] font-bold uppercase tracking-[0.14em] text-white/25">Basé sur {searchInsight.sampleSize} ajout{searchInsight.sampleSize > 1 ? "s" : ""} observé{searchInsight.sampleSize > 1 ? "s" : ""}</p>
                        </div>
                      </div>
                    </div>
                  )}

                  {results.length > 0 && (
                    <div className="mt-6 grid gap-3 md:grid-cols-2">

                      {results.map((video) => (
                        <div
                          key={video.id}
                          className="group flex gap-3 rounded-[22px] border border-white/[0.07] bg-black/20 p-3 transition hover:border-purple-400/25 hover:bg-white/[0.045]"
                        >

                          <img
                            src={video.thumbnail}
                            alt={video.title}
                            className="h-24 w-32 shrink-0 rounded-2xl object-cover"
                          />

                          <div className="flex min-w-0 flex-1 flex-col justify-between py-1">

                            <p className="line-clamp-2 text-sm font-black leading-snug">
                              {video.title}
                            </p>

                            <button
                              onClick={() => addYoutubeSong(video)}
                              className="mt-3 w-fit rounded-xl bg-white/[0.08] px-4 py-2 text-xs font-black transition group-hover:bg-gradient-to-r group-hover:from-purple-600 group-hover:to-pink-500"
                            >
                              <span className="flex items-center gap-1.5">
                                <Plus className="h-3.5 w-3.5" />
                                {addingVideoId === video.id ? "Ajout…" : "Ajouter"}
                              </span>
                            </button>

                          </div>

                        </div>
                      ))}

                    </div>
                  )}
                </>
              )}

            </section>


            <section
              className={`${KARAOKE_ENABLED && activeMobileTab === "karaoke" ? "block" : "hidden"} premium-glass-card w-full min-w-0 max-w-full overflow-x-hidden rounded-[24px] border border-fuchsia-300/15 bg-gradient-to-br from-fuchsia-500/[0.07] via-purple-500/[0.045] to-cyan-500/[0.035] p-3 backdrop-blur-xl md:hidden`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl border border-fuchsia-300/20 bg-fuchsia-500/10 text-fuchsia-200">
                      <Mic2 className="h-5 w-5" />
                    </div>
                    <div>
                      <p className="text-[10px] font-black uppercase tracking-[0.2em] text-fuchsia-300">
                        Mode Karaoké
                      </p>
                      <h2 className="mt-0.5 text-xl font-black">Catalogue Karaoké</h2>
                    </div>
                  </div>

                  <p className="mt-3 text-sm leading-6 text-white/40">
                    Choisis d’abord un artiste, puis le morceau à ajouter. Seuls les titres avec paroles synchronisées sont proposés.
                  </p>
                </div>
              </div>

              <button
                type="button"
                onClick={openKaraokeScreen}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-cyan-300/20 bg-cyan-500/10 px-4 py-3 text-xs font-black text-cyan-100 transition active:scale-[.99]"
              >
                <Expand className="h-4 w-4" />
                Ouvrir l’écran paroles
              </button>

              <div className="mt-4 w-full min-w-0 max-w-full overflow-hidden rounded-[20px] border border-white/[0.07] bg-black/20 p-3">
                <div className="relative w-full min-w-0 max-w-full">
                  <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
                  <input
                    value={karaokeCatalogSearch}
                    onChange={(e) => setKaraokeCatalogSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        setKaraokeDebouncedSearch(karaokeCatalogSearch.trim());
                      }
                    }}
                    placeholder="Rechercher un artiste ou un titre..."
                    className="block w-full min-w-0 max-w-full rounded-2xl border border-white/10 bg-black/25 py-3.5 pl-11 pr-4 text-sm outline-none transition placeholder:text-white/25 focus:border-fuchsia-400/50"
                  />
                </div>

                <div className="mt-2 grid w-full min-w-0 max-w-full grid-cols-[minmax(0,1fr)_auto] gap-2">
                  <button
                    type="button"
                    onClick={() => setKaraokeDebouncedSearch(karaokeCatalogSearch.trim())}
                    disabled={karaokeCatalogLoading}
                    className="rounded-2xl bg-gradient-to-r from-fuchsia-600 to-purple-600 px-4 py-3 text-xs font-black text-white disabled:opacity-50"
                  >
                    {karaokeCatalogLoading ? "Chargement…" : "Rechercher"}
                  </button>

                  {karaokeCatalogSearch.trim() ? (
                    <button
                      type="button"
                      onClick={() => {
                        setKaraokeCatalogSearch("");
                        setKaraokeDebouncedSearch("");
                      }}
                      className="rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-3 text-xs font-black text-white/60"
                    >
                      Tout
                    </button>
                  ) : null}
                </div>

                <p className="mt-3 text-xs font-bold text-fuchsia-100/60">
                  {karaokeCatalog
                    ? `${karaokeArtistGroups.length} artiste${karaokeArtistGroups.length > 1 ? "s" : ""} · ${karaokeUniqueSongCount} morceau${karaokeUniqueSongCount > 1 ? "x" : ""} uniques`
                    : "Chargement du catalogue…"}
                </p>
              </div>

              {renderKaraokeArtistFolders()}
            </section>

            {party.history?.length > 0 && (
              <section className={`${activeMobileTab === "queue" ? "block" : "hidden"} premium-glass-card rounded-[24px] border border-white/10 bg-white/[0.045] p-3 backdrop-blur-xl sm:p-6 md:block md:rounded-[30px]`}>

                <div className="mb-5">

                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-300">
                    Souvenirs de la soirée
                  </p>

                  <h2 className="mt-1 text-2xl font-black">
                    Historique
                  </h2>

                </div>

                <div className="grid gap-3 sm:grid-cols-2">

                  {party.history.map((song, index) => (
                    <div
                      key={`${song.videoId}-${index}`}
                      className="flex items-center gap-3 rounded-[20px] border border-white/[0.07] bg-black/20 p-3"
                    >

                      <img
                        src={song.thumbnail}
                        alt={song.title}
                        className="h-16 w-16 rounded-2xl object-cover opacity-80"
                      />

                      <div className="min-w-0">

                        <p className="truncate font-bold text-white/80">
                          {song.title}
                        </p>

                        <p className="mt-1 text-sm text-white/35">
                          Ajouté par {song.addedBy}
                        </p>

                      </div>

                    </div>
                  ))}

                </div>

              </section>
            )}


            {/* PartyBrain desktop — volontairement placé tout en bas de la colonne principale */}
<section className="v6-intelligence-suite hidden overflow-hidden rounded-[32px] border border-cyan-300/15 bg-gradient-to-br from-cyan-400/[0.08] via-purple-500/[0.08] to-pink-500/[0.07] p-4 shadow-[0_28px_90px_rgba(0,0,0,0.28)] backdrop-blur-2xl sm:p-6 md:block">
              <div className="v6-suite-header">
                <div className="flex items-start gap-3">
                  <div className={`partybrain-orb ${loadingSuggestions ? "partybrain-orb--thinking" : ""}`}>
                    <BrainCircuit className="h-6 w-6 text-cyan-100" />
                    <span className="partybrain-orb__ring" aria-hidden="true" />
                  </div>
                  <div>
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-xs font-black uppercase tracking-[0.2em] text-cyan-300">PartyBrain V2</p>
                      <span className="partybrain-status"><span className="partybrain-status__dot" />{loadingSuggestions ? "Analyse en cours" : "Analyse temps réel"}</span>
                    </div>
                    <h2 className="mt-1 text-2xl font-black">Le cerveau de la soirée</h2>
                    <p className="mt-2 max-w-2xl text-sm text-white/42">Analyse les styles, l’énergie, les votes, la participation et la prochaine transition.</p>
                  </div>
                </div>
                <div className="v6-confidence"><span>{moodConfidence || "—"}</span><small>% confiance</small></div>
              </div>

              <div className="v6-metrics-grid">
                <article className="v6-metric-card v6-metric-card--mood">
                  <div className="v6-metric-icon"><Activity className="h-5 w-5" /></div>
                  <p>Ambiance détectée</p>
                  <strong>{partyBrainMood}</strong>
                  <span>Secondaire : {partyBrainSecondaryMood}</span>
                </article>
                <article className="v6-metric-card v6-metric-card--energy">
                  <div className="flex items-center justify-between"><div className="v6-metric-icon"><Gauge className="h-5 w-5" /></div><b>{partyBrainEnergy || "—"}%</b></div>
                  <p>Énergie</p>
                  <strong>{energyLabel}</strong>
                  <div className="partybrain-energy"><span style={{ width: `${partyBrainEnergy}%` }} /></div>
                  <span className={energyTrend >= 0 ? "text-emerald-300" : "text-orange-300"}>{energyTrend >= 0 ? "+" : ""}{energyTrend}% sur la dynamique récente</span>
                </article>
                <article className="v6-metric-card v6-metric-card--people">
                  <div className="v6-metric-icon"><UsersRound className="h-5 w-5" /></div>
                  <p>Participation</p>
                  <strong>{participationRate}% active</strong>
                  <span>{party.participants.length} invité{party.participants.length > 1 ? "s" : ""} · {totalSessionVotes} votes</span>
                </article>
                <article className="v6-metric-card v6-metric-card--transition">
                  <div className="flex items-center justify-between"><div className="v6-metric-icon"><Route className="h-5 w-5" /></div><b>{queue[0] ? `${nextTransitionScore}%` : "—"}</b></div>
                  <p>Transition suivante</p>
                  <strong>{currentStyle} → {nextStyle}</strong>
                  <span>{transitionMessage}</span>
                </article>
              </div>

              <div className="v6-mixmate-grid">
                <article className="v6-mixmate-card">
                  <div className="v6-mixmate-avatar"><img src="/branding/icon.png" alt="" /><span /></div>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><p className="text-sm font-black text-white">MixMate</p><span className="v6-ai-badge">Assistant IA</span></div>
                    <p className="mt-2 text-base font-semibold leading-7 text-white/80">{mixMateAdvice}</p>
                    <div className="mt-4 flex flex-wrap gap-2">
                      <span className="v6-advice-chip"><Zap className="h-3.5 w-3.5" /> Conseil DJ</span>
                      <span className="v6-advice-chip"><TrendingUp className="h-3.5 w-3.5" /> {energyTrend >= 0 ? "Dynamique positive" : "Relance conseillée"}</span>
                    </div>
                  </div>
                </article>

                <article className="v6-session-card">
                  <div className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-purple-300" /><p className="text-xs font-black uppercase tracking-[0.16em] text-white/45">Analyse de soirée</p></div>
                  <div className="v6-session-stats">
                    <div><strong>{party.history?.length || 0}</strong><span>titres joués</span></div>
                    <div><strong>{sessionDurationMinutes ? `${sessionDurationMinutes} min` : "—"}</strong><span>session</span></div>
                    <div><strong>{totalSessionVotes}</strong><span>votes</span></div>
                  </div>
                  <p>{party.currentSong ? `Style dominant : ${partyBrainMood}. ${energyLabel === "Très forte" ? "Le pic d’ambiance est en cours." : "PartyBrain continue d’apprendre de la soirée."}` : "L’analyse démarre avec le premier morceau."}</p>
                </article>
              </div>

              <div className="v6-recommendations-head">
                <div><p className="text-xs font-black uppercase tracking-[0.18em] text-cyan-300">Suggestions personnalisées</p><h3 className="mt-1 text-xl font-black">À mettre maintenant</h3></div>
                <div className="partybrain-thinking" aria-hidden="true"><div className="partybrain-thinking__core"><WandSparkles className="h-6 w-6" /></div><p>{loadingSuggestions ? "MixMate réfléchit…" : `${suggestions.length} choix préparé${suggestions.length > 1 ? "s" : ""}`}</p></div>
              </div>

              {loadingSuggestions ? (
                <div className="mt-5 grid gap-3 md:grid-cols-2">{[0,1,2,3].map((item) => <div key={item} className="h-28 animate-pulse rounded-[22px] border border-white/[0.06] bg-white/[0.035]" />)}</div>
              ) : suggestions.length > 0 ? (
                <div className="mt-5 grid gap-3 md:grid-cols-2">
                  {suggestions.map((video, index) => {
                    const suggestionStyle = detectPartyStyle(`${video.title || ""} ${video.artistName || ""} ${video.channelTitle || ""}`).name;
                    const compatibility = transitionScore(currentStyle, suggestionStyle) - Math.min(8, index * 2);
                    return (
                      <article key={video.id} className="suggestion-card v6-suggestion-card group relative flex gap-3 overflow-hidden rounded-[22px] border border-white/[0.08] bg-black/25 p-3">
                        <div className="absolute right-3 top-3 rounded-full border border-cyan-300/15 bg-cyan-950/70 px-2.5 py-1 text-[10px] font-black text-cyan-200">{compatibility}% compatible</div>
                        <img src={video.thumbnail} alt={video.title} className="h-24 w-32 shrink-0 rounded-2xl object-cover" />
                        <div className="flex min-w-0 flex-1 flex-col justify-between py-1 pr-1">
                          <div><p className="line-clamp-2 pr-20 text-sm font-black leading-snug">{video.title}</p><p className="mt-1 text-xs text-white/35">{suggestionStyle} · Choix #{index + 1}</p></div>
                          <button onClick={() => addYoutubeSong(video, "partybrain_suggestion")} disabled={addingVideoId === video.id} className="suggestion-add mt-3 w-fit rounded-xl px-4 py-2 text-xs font-black"><Plus className="h-3.5 w-3.5" />{addingVideoId === video.id ? "Ajout…" : "Ajouter à la file"}</button>
                        </div>
                      </article>
                    );
                  })}
                </div>
              ) : (
                <div className="mt-5 rounded-[22px] border border-dashed border-white/10 bg-black/20 px-5 py-8 text-center"><WandSparkles className="mx-auto h-6 w-6 text-purple-300" /><p className="mt-3 font-black">Lance un morceau pour réveiller PartyBrain V2.</p><p className="mt-1 text-sm text-white/35">MixMate analysera ensuite l’ambiance et guidera le DJ.</p></div>
              )}
            </section>


          </div>

          <aside className="desktop-side-column space-y-6 lg:sticky lg:top-5 lg:self-start">

            <section className={`${activeMobileTab === "guests" ? "block" : "hidden"} rounded-[24px] border border-white/10 bg-white/[0.045] p-4 backdrop-blur-xl md:block md:rounded-[30px] md:p-5`}>

              <div className="mb-4 flex items-center justify-between">

                <div>

                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-purple-400">
                    Invitation
                  </p>

                  <h2 className="mt-1 text-xl font-black">
                    Rejoins la soirée
                  </h2>

                </div>

                <div className="rounded-xl border border-purple-400/20 bg-purple-500/10 px-3 py-2 text-sm font-black text-purple-300">
                  {party.code}
                </div>

              </div>

              <div className="qr-live-shell relative overflow-hidden rounded-[30px] p-[1px]">
                <span className="qr-live-shell__halo" aria-hidden="true" />
                <div className="qr-live-inner relative rounded-[29px] bg-[#0d0b18] p-5">
                  <div className="absolute -left-8 -top-8 h-24 w-24 rounded-full bg-purple-500/20 blur-3xl" />
                  <div className="absolute -bottom-8 -right-8 h-24 w-24 rounded-full bg-orange-400/15 blur-3xl" />
                  <div className="qr-live-code relative rounded-[22px] bg-white p-4 shadow-[inset_0_0_0_1px_rgba(0,0,0,0.06)]">
                    <span className="qr-corner qr-corner--tl" aria-hidden="true" />
                    <span className="qr-corner qr-corner--tr" aria-hidden="true" />
                    <span className="qr-corner qr-corner--bl" aria-hidden="true" />
                    <span className="qr-corner qr-corner--br" aria-hidden="true" />
                    <QRCodeCanvas
                      value={shareUrl || `http://localhost:3000/party/${party.code}`}
                      size={280}
                      level="H"
                      bgColor="#ffffff"
                      fgColor="#171126"
                      imageSettings={{
                        src: "/branding/icon.png",
                        width: 58,
                        height: 58,
                        excavate: true,
                      }}
                      className="h-auto w-full rounded-xl"
                    />
                  </div>
                  <div className="relative mt-4 flex items-center justify-between rounded-2xl border border-white/10 bg-white/[0.045] px-4 py-3">
                    <span className="text-xs font-bold uppercase tracking-[0.18em] text-white/35">Code soirée</span>
                    <strong className="text-lg tracking-[0.18em] text-purple-200">{party.code}</strong>
                  </div>
                </div>
              </div>

              <p className="mt-4 text-center text-sm text-white/40">
                Scanne le QR code pour participer et voter.
              </p>

              <button
                onClick={copyInvitation}
                className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.06] px-4 py-3 text-sm font-black transition hover:border-purple-400/30 hover:bg-purple-500/10"
              >
                {copied ? <Check className="h-4 w-4 text-emerald-300" /> : <Copy className="h-4 w-4 text-purple-300" />}
                {copied ? "Lien copié" : "Copier le lien"}
              </button>

            </section>

            {!playerName ? (
              <section className={`${activeMobileTab === "guests" ? "block" : "hidden"} premium-glass-card rounded-[24px] border border-pink-400/20 bg-gradient-to-br from-pink-500/10 to-purple-600/10 p-4 backdrop-blur-xl md:block md:rounded-[30px] md:p-5`}>

                <div className="mb-5 flex h-12 w-12 items-center justify-center rounded-2xl border border-pink-400/20 bg-pink-500/10 shadow-[0_0_28px_rgba(236,72,153,0.12)]">
                  <UserPlus className="h-5 w-5 text-pink-300" />
                </div>

                <h2 className="text-xl font-black">
                  Comment tu t’appelles ?
                </h2>

                <p className="mt-2 text-sm leading-relaxed text-white/40">
                  Ton prénom apparaîtra sur les morceaux que tu ajoutes.
                </p>

                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      joinParty();
                    }
                  }}
                  placeholder="Ton prénom"
                  className="mt-5 w-full rounded-2xl border border-white/10 bg-black/25 px-4 py-4 outline-none transition placeholder:text-white/25 focus:border-pink-400/50"
                />

                {isInAppBrowser ? (
                  <div className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-500/[0.08] px-4 py-3 text-left">
                    <p className="text-sm font-black text-amber-100">
                      Ouvert depuis une application
                    </p>
                    <p className="mt-1 text-xs leading-5 text-amber-50/65">
                      Sur certains Android, Snapchat ou un autre navigateur intégré peut bloquer la caméra et la galerie.
                      Si rien ne s’ouvre, utilise le menu de l’application puis « Ouvrir dans le navigateur ».
                      Tu peux aussi continuer sans photo : MixParty te donnera un avatar automatiquement.
                    </p>
                  </div>
                ) : null}

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <label
                    htmlFor="mixparty-profile-camera-join"
                    aria-disabled={uploadingAvatar}
                    className={`flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-pink-400/25 bg-pink-500/10 px-3 py-3 text-sm font-black text-pink-100 transition hover:border-pink-300/45 hover:bg-pink-500/15 ${
                      uploadingAvatar ? "pointer-events-none cursor-wait opacity-50" : ""
                    }`}
                  >
                    <Camera className="h-5 w-5 shrink-0" />
                    <span>{uploadingAvatar ? "Préparation…" : "Prendre une photo"}</span>
                  </label>

                  <label
                    htmlFor="mixparty-profile-gallery-join"
                    aria-disabled={uploadingAvatar}
                    className={`flex min-h-14 cursor-pointer items-center justify-center gap-2 rounded-2xl border border-purple-400/25 bg-purple-500/10 px-3 py-3 text-sm font-black text-purple-100 transition hover:border-purple-300/45 hover:bg-purple-500/15 ${
                      uploadingAvatar ? "pointer-events-none cursor-wait opacity-50" : ""
                    }`}
                  >
                    <Images className="h-5 w-5 shrink-0" />
                    <span>Choisir dans la galerie</span>
                  </label>
                </div>

                <input
                  id="mixparty-profile-camera-join"
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="sr-only"
                  disabled={uploadingAvatar}
                  onChange={handleProfilePhotoSelection}
                />

                <input
                  id="mixparty-profile-gallery-join"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={uploadingAvatar}
                  onChange={handleProfilePhotoSelection}
                />

                {participantAvatar && (
                  <div className="mt-3 flex items-center gap-3 rounded-2xl border border-white/10 bg-black/20 p-3">
                    <img src={participantAvatar} alt="Aperçu de ta photo" className="h-12 w-12 rounded-xl object-cover" />
                    <div>
                      <p className="text-sm font-black text-white">Photo sélectionnée</p>
                      <p className="text-xs text-white/45">Elle sera utilisée comme avatar dans la soirée.</p>
                    </div>
                  </div>
                )}

                <button
                  onClick={joinParty}
                  className="group mt-3 w-full rounded-2xl border border-white/20 bg-gradient-to-r from-purple-600 via-pink-500 to-orange-400 px-5 py-4 font-black shadow-[0_14px_35px_rgba(168,85,247,0.2)] transition duration-300 hover:-translate-y-0.5 hover:brightness-110 active:translate-y-0 active:scale-[0.98]"
                >
                  <span className="flex items-center justify-center gap-2">
                    <UserPlus className="h-4 w-4" />
                    {joining ? "Connexion…" : "Rejoindre la soirée"}
                  </span>
                </button>

              </section>
            ) : (
              <section className={`${activeMobileTab === "guests" ? "block" : "hidden"} premium-glass-card rounded-[24px] border border-purple-400/20 bg-gradient-to-br from-purple-600/10 to-pink-500/[0.07] p-4 backdrop-blur-xl md:block md:rounded-[30px] md:p-5`}>

                <div className="flex items-center gap-4">

                  <div className="relative h-14 w-14 shrink-0 overflow-hidden rounded-2xl border border-purple-300/30 bg-gradient-to-br from-purple-600 to-pink-500 shadow-[0_0_24px_rgba(168,85,247,0.22)]">
                    {participantAvatar ? (
                      <img src={participantAvatar} alt="Ton avatar" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center text-xl font-black uppercase">{playerName.charAt(0)}</div>
                    )}
                  </div>

                  <div>

                    <p className="text-sm text-white/40">
                      Connecté en tant que
                    </p>

                    <p className="text-lg font-black">
                      {playerName}
                    </p>

                  </div>

                </div>

                {isInAppBrowser ? (
                  <div className="mt-4 rounded-2xl border border-amber-300/20 bg-amber-500/[0.08] px-4 py-3 text-xs leading-5 text-amber-50/65">
                    Si la caméra ou la galerie ne s’ouvre pas depuis Snapchat ou une autre application,
                    ouvre MixParty dans ton navigateur Android.
                  </div>
                ) : null}

                <div className="mt-4 grid grid-cols-2 gap-3">
                  <label
                    htmlFor="mixparty-profile-camera-settings"
                    aria-disabled={uploadingAvatar}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-3 text-sm font-bold text-white/70 transition hover:border-pink-400/30 hover:bg-pink-500/10 ${
                      uploadingAvatar ? "pointer-events-none opacity-50" : ""
                    }`}
                  >
                    <Camera className="h-4 w-4 text-pink-300" />
                    Prendre une photo
                  </label>
                  <label
                    htmlFor="mixparty-profile-gallery-settings"
                    aria-disabled={uploadingAvatar}
                    className={`flex cursor-pointer items-center justify-center gap-2 rounded-2xl border border-white/10 bg-white/[0.05] px-3 py-3 text-sm font-bold text-white/70 transition hover:border-purple-400/30 hover:bg-purple-500/10 ${
                      uploadingAvatar ? "pointer-events-none opacity-50" : ""
                    }`}
                  >
                    <Images className="h-4 w-4 text-purple-300" />
                    Galerie
                  </label>
                </div>

                <input
                  id="mixparty-profile-camera-settings"
                  type="file"
                  accept="image/*"
                  capture="user"
                  className="sr-only"
                  disabled={uploadingAvatar}
                  onChange={handleProfilePhotoSelection}
                />
                <input
                  id="mixparty-profile-gallery-settings"
                  type="file"
                  accept="image/*"
                  className="sr-only"
                  disabled={uploadingAvatar}
                  onChange={handleProfilePhotoSelection}
                />

                <div className="mt-3 rounded-2xl border border-white/[0.07] bg-black/20 px-4 py-3 text-sm text-white/50">
                  Sans photo personnelle, MixParty t’attribue automatiquement un avatar unique.
                </div>

                <button
                  type="button"
                  onClick={openProfileFromParty}
                  className="group mt-3 flex w-full items-center justify-center gap-2 rounded-2xl border border-fuchsia-300/20 bg-gradient-to-r from-violet-500/[0.12] via-fuchsia-500/[0.12] to-orange-400/[0.08] px-4 py-3 text-sm font-black text-fuchsia-100 transition hover:-translate-y-0.5 hover:border-fuchsia-300/35 hover:bg-fuchsia-500/[0.14]"
                >
                  <UserRound className="h-4 w-4 transition group-hover:scale-110" />
                  Voir mon profil
                </button>

              </section>
            )}

            <section className={`${activeMobileTab === "guests" ? "block" : "hidden"} participants-panel premium-glass-card rounded-[24px] p-4 md:block md:rounded-[30px] md:p-5`}>

              <div className="participants-panel__header mb-5 flex items-center justify-between gap-4">

                <div>

                  <p className="text-xs font-bold uppercase tracking-[0.2em] text-orange-300">
                    Communauté en direct
                  </p>

                  <h2 className="mt-1 text-xl font-black">
                    Participants
                  </h2>

                </div>

                <span className="participants-count">
                  <span className="participants-count__dot" />
                  {party.participants.length} en ligne
                </span>

              </div>

              {party.participants.length > 0 ? (
                <div className="participants-list">

                  {party.participants.map((participant, index) => {
                    const isDjParticipant = isPlaybackController && participant.id === participantId;

                    return (
                      <div
                        key={`${participant.id || participant.name}-${index}`}
                        className={`participant-card ${isDjParticipant ? "participant-card--dj" : ""}`}
                        style={{ animationDelay: `${Math.min(index, 8) * 70}ms` }}
                      >
                        <div className="participant-avatar-shell">
                          <div className="participant-avatar-ring" aria-hidden="true" />
                          <div className="participant-avatar">
                            {participant.avatar ? (
                              <img src={participant.avatar} alt={`Avatar de ${participant.name}`} className="h-full w-full object-cover" />
                            ) : (
                              <div className="flex h-full w-full items-center justify-center text-lg font-black uppercase">
                                {participant.name.trim().charAt(0) || "?"}
                              </div>
                            )}
                          </div>
                          <span className="participant-online-dot" title="En ligne" />
                        </div>

                        <div className="min-w-0 flex-1">
                          <div className="flex min-w-0 items-center gap-2">
                            <p className="truncate font-black text-white/90">{participant.name}</p>
                            {isDjParticipant && <span className="participant-dj-badge"><Crown className="h-3 w-3" /> DJ</span>}
                          </div>
                          <p className="mt-0.5 truncate text-xs font-semibold text-emerald-300/65">En ligne maintenant</p>
                        </div>

                        <span className="participant-live-pill">LIVE</span>
                      </div>
                    );
                  })}

                </div>
              ) : (
                <p className="participants-empty">
                  Aucun participant pour le moment.
                </p>
              )}

            </section>

            <section className="hidden premium-glass-card overflow-hidden rounded-[22px] border border-cyan-400/15 bg-cyan-500/[0.045] p-3 backdrop-blur-xl md:block md:rounded-[26px] md:p-4">
              <button
                type="button"
                onClick={togglePartyBrainAutoRelay}
                disabled={!isPlaybackController || partyBrainRelayUpdating}
                className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  party?.partyBrainAutoRelayEnabled
                    ? "border-emerald-400/25 bg-emerald-500/15 text-emerald-100"
                    : "border-white/10 bg-black/20 text-white"
                }`}
              >
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                    party?.partyBrainAutoRelayEnabled
                      ? "bg-emerald-400/15 text-emerald-300"
                      : "bg-cyan-400/10 text-cyan-300"
                  }`}
                >
                  {partyBrainRelayUpdating ? (
                    <RefreshCw className="h-5 w-5 animate-spin" />
                  ) : (
                    <Bot className="h-5 w-5" />
                  )}
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black">
                    {party?.partyBrainAutoRelayEnabled
                      ? "Relais PartyBrain activé"
                      : "Activer le relais PartyBrain"}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-white/45">
                    {party?.partyBrainAutoRelayEnabled
                      ? "PartyBrain choisira une musique adaptée si la file devient vide."
                      : "PartyBrain ne prendra le relais que lorsque la file sera vide."}
                  </span>
                </span>

                <span
                  className={`relative h-7 w-12 shrink-0 rounded-full border transition ${
                    party?.partyBrainAutoRelayEnabled
                      ? "border-emerald-300/30 bg-emerald-400/30"
                      : "border-white/10 bg-white/10"
                  }`}
                >
                  <span
                    className={`absolute top-1 h-5 w-5 rounded-full bg-white shadow-lg transition ${
                      party?.partyBrainAutoRelayEnabled ? "left-6" : "left-1"
                    }`}
                  />
                </span>
              </button>

              {!isPlaybackController && (
                <p className="mt-2 px-1 text-[10px] font-bold text-white/30">
                  Ce réglage est disponible uniquement sur l’appareil du créateur.
                </p>
              )}
            </section>

            <section className={`hidden premium-glass-card overflow-hidden rounded-[22px] border p-3 backdrop-blur-xl transition md:block md:rounded-[26px] md:p-4 ${
              djModeActive
                ? "border-emerald-400/25 bg-emerald-500/[0.08]"
                : "border-white/10 bg-white/[0.035]"
            }`}>
              <button
                type="button"
                onClick={djModeActive ? deactivateDjMode : activateDjMode}
                disabled={!djModeActive && !isPlaybackController}
                className={`flex w-full items-center gap-3 rounded-2xl border px-3 py-3 text-left transition disabled:cursor-not-allowed disabled:opacity-45 ${
                  djModeActive
                    ? "border-emerald-400/25 bg-emerald-500/15 text-emerald-100"
                    : "border-white/10 bg-black/20 text-white"
                }`}
              >
                <span
                  className={`grid h-10 w-10 shrink-0 place-items-center rounded-xl ${
                    djModeActive
                      ? "bg-emerald-400/15 text-emerald-300"
                      : "bg-orange-400/10 text-orange-300"
                  }`}
                >
                  <Headphones className="h-5 w-5" />
                </span>

                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-black">
                    {djModeActive
                      ? "Mode DJ activé"
                      : isPlaybackController
                        ? "Activer le mode DJ"
                        : "Disponible sur l’appareil DJ"}
                  </span>
                  <span className="mt-0.5 block text-xs leading-5 text-white/45">
                    {djModeActive
                      ? "L’écran reste allumé pendant la diffusion."
                      : "Garde ton écran allumé pendant toute la soirée."}
                  </span>
                </span>

                <span
                  className={`h-3 w-3 shrink-0 rounded-full ${
                    djModeActive
                      ? "animate-pulse bg-emerald-400 shadow-[0_0_14px_rgba(52,211,153,.85)]"
                      : "bg-white/20"
                  }`}
                />
              </button>

              {djModeActive && (
                <div className="mt-2 flex flex-wrap items-center gap-2">
                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black ${
                    networkOnline
                      ? "border-emerald-400/15 bg-emerald-400/10 text-emerald-300"
                      : "border-red-400/15 bg-red-400/10 text-red-300"
                  }`}>
                    {networkOnline ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
                    {networkOnline ? "Connecté" : "Hors ligne"}
                  </span>

                  <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-black/20 px-2.5 py-1 text-[10px] font-black text-white/55">
                    <Battery className="h-3 w-3" />
                    {batteryLevel === null ? "Batterie —" : `${batteryLevel} %`}
                  </span>

                  <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-black ${
                    wakeLockActive
                      ? "border-emerald-400/15 bg-emerald-400/10 text-emerald-300"
                      : "border-amber-400/15 bg-amber-400/10 text-amber-300"
                  }`}>
                    <Sparkles className="h-3 w-3" />
                    {wakeLockActive ? "Écran maintenu" : "Wake Lock indisponible"}
                  </span>

                  <button
                    type="button"
                    onClick={resumePlayback}
                    className="ml-auto inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-3 py-1.5 text-[10px] font-black text-white/70"
                  >
                    <RefreshCw className="h-3 w-3" />
                    Reprendre
                  </button>

                  <button
                    type="button"
                    onClick={activateTvMode}
                    className="inline-flex items-center gap-1.5 rounded-full border border-purple-400/15 bg-purple-500/10 px-3 py-1.5 text-[10px] font-black text-purple-200"
                  >
                    <Expand className="h-3 w-3" />
                    Mode TV
                  </button>

                  {!castConnected ? (
                    <button
                      type="button"
                      onClick={() => void startMixPartyCast("tv")}
                      disabled={!castSdkReady || castConnecting}
                      className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/20 bg-cyan-500/10 px-3 py-1.5 text-[10px] font-black text-cyan-100 transition hover:bg-cyan-500/15 disabled:cursor-not-allowed disabled:opacity-40"
                      title={
                        !castSdkReady
                          ? "Initialisation Google Cast…"
                          : `Google Cast : ${castStateLabel}`
                      }
                    >
                      <Cast className={`h-3 w-3 ${castConnecting ? "animate-pulse" : ""}`} />
                      {castConnecting ? "Connexion…" : "Caster sur TV"}
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/20 bg-emerald-500/10 px-2.5 py-1.5 text-[10px] font-black text-emerald-200">
                        <Cast className="h-3 w-3" />
                        {castDeviceName || "TV"} connectée
                      </span>
                      <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-300/15 bg-cyan-500/[0.08] px-2.5 py-1.5 text-[10px] font-black text-cyan-100/80">
                        {castReceiverStatus}
                      </span>
                      <span
                        className="max-w-[420px] truncate rounded-full border border-white/10 bg-black/20 px-2.5 py-1.5 text-[9px] font-bold text-white/45"
                        title={castSessionDebug}
                      >
                        {castSessionDebug}
                      </span>

                      <button
                        type="button"
                        onClick={() => void sendCastDisplayMode("tv")}
                        className={`rounded-full border px-2.5 py-1.5 text-[10px] font-black transition ${
                          castDisplayMode === "tv"
                            ? "border-purple-300/30 bg-purple-500/20 text-purple-100"
                            : "border-white/10 bg-white/[0.05] text-white/55"
                        }`}
                      >
                        📺 TV
                      </button>

                      {KARAOKE_ENABLED ? (
                        <button
                          type="button"
                          onClick={() => void sendCastDisplayMode("karaoke")}
                          className={`rounded-full border px-2.5 py-1.5 text-[10px] font-black transition ${
                            castDisplayMode === "karaoke"
                              ? "border-fuchsia-300/30 bg-fuchsia-500/20 text-fuchsia-100"
                              : "border-white/10 bg-white/[0.05] text-white/55"
                          }`}
                        >
                          🎤 Karaoké
                        </button>
                      ) : null}

                      <button
                        type="button"
                        onClick={() => void stopMixPartyCast()}
                        className="rounded-full border border-red-300/15 bg-red-500/10 px-2.5 py-1.5 text-[10px] font-black text-red-200 transition hover:bg-red-500/15"
                      >
                        Arrêter
                      </button>
                    </div>
                  )}
                </div>
              )}
              {isPartyCreator ? (
                <button
                  type="button"
                  onClick={() => setEndPartyConfirmOpen(true)}
                  className="mt-3 flex w-full items-center gap-3 rounded-2xl border border-rose-300/20 bg-gradient-to-r from-rose-500/[0.13] via-fuchsia-500/[0.08] to-orange-500/[0.08] px-3 py-3 text-left text-rose-50 shadow-[0_14px_40px_rgba(244,63,94,.08)] transition hover:-translate-y-0.5 hover:border-rose-300/30 hover:bg-rose-500/[0.16]"
                >
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl border border-rose-300/15 bg-rose-500/10 text-rose-200">
                    <DoorClosed className="h-5 w-5" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-black">
                      Terminer la soirée
                    </span>
                    <span className="mt-0.5 block text-xs leading-5 text-white/45">
                      Fige les résultats et génère le classement final.
                    </span>
                  </span>
                  <span className="rounded-full border border-rose-300/15 bg-rose-500/10 px-2.5 py-1 text-[9px] font-black uppercase tracking-[.12em] text-rose-200">
                    DJ
                  </span>
                </button>
              ) : null}

            </section>

          </aside>

        </div>

        {tvModeActive && (
          <section className={`v60-tv ${tvPlayback.state === 1 ? "v60-tv--playing" : "v60-tv--paused"}`} aria-label="Mode TV MixParty">
            <div className="v60-tv__backdrop" style={party.currentSong && hasHdCover(party.currentSong) ? { backgroundImage: `url(${getSongArtwork(party.currentSong)})` } : undefined} />
            <div className="v60-tv__veil" />

            <header className="v60-tv__header">
              <div className="v60-tv__brand">
                <img src="/branding/icon.png" alt="MixParty" />
                <strong>MIX<span>PARTY</span></strong>
                <em>MODE TV</em>
              </div>
              <div className="v60-tv__header-stats">
                <div><UsersRound /><b>{party.participants.length}</b><span>participants en ligne</span></div>
                <div><TrendingUp /><b>{totalVisibleVotes}</b><span>votes en temps réel</span></div>
              </div>
              {externalDisplayMode !== "tv" ? (
                <div className="flex items-center gap-2">
                  {KARAOKE_ENABLED ? (
                    <button
                      type="button"
                      onClick={() => setKaraokeScreenOpen(true)}
                      className="inline-flex items-center gap-2 rounded-xl border border-fuchsia-300/25 bg-fuchsia-500/10 px-4 py-2 text-xs font-black text-fuchsia-100 transition hover:bg-fuchsia-500/15"
                    >
                      <Mic2 className="h-4 w-4" />
                      Karaoké
                    </button>
                  ) : null}
                  <button type="button" onClick={deactivateTvMode} className="v60-tv__close">Quitter</button>
                </div>
              ) : (
                <div className="rounded-full border border-emerald-300/15 bg-emerald-500/10 px-3 py-2 text-[10px] font-black uppercase tracking-[.16em] text-emerald-200">
                  Écran connecté
                </div>
              )}
            </header>

            <main className="v60-tv__grid">
              <section className="v60-tv__now">
                <div className="v60-tv__current-pill">EN COURS</div>
                <div className="v60-tv__now-grid">
                  <div className="v60-tv__cover-wrap yt-compliance-tv-player">
                    {isPlaybackController && party.currentSong ? (
                      <div className="yt-compliance-tv-player__frame">
                        <div
                          ref={(element) => {
                            if (tvModeActive) {
                              setPlayerHostElement(element);
                            }
                          }}
                          className="mixparty-youtube-host mixparty-youtube-host--clip-visible absolute inset-0 h-full w-full overflow-hidden bg-black [&>iframe]:!h-full [&>iframe]:!w-full"
                        />
                      </div>
                    ) : (
                      <>
                        <div className="v60-tv__cover-glow" />
                        {party.currentSong?.thumbnail ? (
                          <img src={getSongArtwork(party.currentSong)} alt={hasHdCover(party.currentSong) ? "Pochette du morceau en lecture" : "Logo MixParty"} className={`v60-tv__cover ${hasHdCover(party.currentSong) ? "" : "v60-tv__cover--logo"}`} />
                        ) : (
                          <div className="v60-tv__cover v60-tv__cover--empty"><Music4 /></div>
                        )}
                      </>
                    )}
                  </div>

                  <div className="v60-tv__track">
                    <h1>{party.currentSong?.title || "La soirée démarre bientôt"}</h1>
                    <p>{party.currentSong?.artistName || party.currentSong?.addedBy || "MixParty"}</p>
                    <div className="v60-tv__progress-row">
                      <span>{Math.floor(tvPlayback.time / 60)}:{String(Math.floor(tvPlayback.time % 60)).padStart(2, "0")}</span>
                      <div className="v60-tv__progress"><i style={{ width: `${tvPlayback.duration > 0 ? Math.min(100, Math.max(0, (tvPlayback.time / tvPlayback.duration) * 100)) : 12}%` }} /></div>
                      <span>{tvPlayback.duration > 0 ? `${Math.floor(tvPlayback.duration / 60)}:${String(Math.floor(tvPlayback.duration % 60)).padStart(2, "0")}` : "LIVE"}</span>
                    </div>
                    <div className="v60-tv__wave" aria-hidden="true">
                      {Array.from({ length: 56 }, (_, index) => (
                        <span key={index} style={{ animationDelay: `${(index % 14) * 62}ms`, height: `${24 + ((index * 23) % 72)}%` }} />
                      ))}
                    </div>
                    <div className="v60-tv__controls">
                      <button type="button" aria-label="Lecture aléatoire"><RefreshCw /></button>
                      <button type="button" aria-label="Titre précédent"><SkipForward className="v60-tv__previous" /></button>
                      <button type="button" className="v60-tv__play" onClick={tvPlayback.state === 1 ? () => playerRef.current?.pauseVideo?.() : resumePlayback} aria-label={tvPlayback.state === 1 ? "Mettre en pause" : "Lire"}>
                        {tvPlayback.state === 1 ? <span className="v60-tv__pause-icon"><i /><i /></span> : <Play />}
                      </button>
                      <button type="button" onClick={nextSong} aria-label="Titre suivant"><SkipForward /></button>
                      <button type="button" aria-label="Répéter"><RefreshCw /></button>
                      <div className="v60-tv__likes"><span>♡</span><b>{totalVisibleVotes}</b></div>
                      <div className="v60-tv__people"><UsersRound /><b>{party.participants.length}</b><span>participants</span></div>
                    </div>
                  </div>
                </div>
              </section>

              <aside className="v60-tv__queue">
                <div className="v60-tv__queue-head"><span>PROCHAINS MORCEAUX</span><span>VOTES EN TEMPS RÉEL</span></div>
                <div className="v60-tv__queue-list">
                  {queue.slice(0, 10).map((song, index) => {
                    const maxVotes = Math.max(1, ...queue.slice(0, 10).map((item) => item.votes || 0));
                    return (
                      <div key={`${song.videoId}-${song.addedAt}`} className={`v60-tv__queue-item ${index === 0 ? "v60-tv__queue-item--next" : ""}`}>
                        <span className="v60-tv__rank">{index + 1}</span>
                        <img src={song.thumbnail} alt="" />
                        <div className="v60-tv__queue-copy"><strong>{song.title}</strong><small>{song.artistName || song.addedBy}</small></div>
                        <b className="v60-tv__vote-count">{song.votes}</b>
                        <div className="v60-tv__vote-bar"><i style={{ width: `${Math.max(8, ((song.votes || 0) / maxVotes) * 100)}%` }} /></div>
                        <span className={`v60-tv__trend ${index % 3 === 0 ? "v60-tv__trend--down" : ""}`}>{index % 3 === 0 ? "↓" : "↑"}</span>
                      </div>
                    );
                  })}
                  {queue.length === 0 && <div className="v60-tv__empty">La file DJ est vide pour le moment.</div>}
                </div>
              </aside>
            </main>

            <footer className="v60-tv__footer">
              <div className="v60-tv__footer-brand">
                <img src="/branding/icon.png" alt="" />
                <div><strong>Mix<span>Party</span></strong><small>La musique, c’est nous.</small></div>
              </div>
              <div className="v60-tv__join-copy"><strong>AJOUTEZ VOS MORCEAUX ET VOTEZ !</strong><span>Scannez le QR code pour rejoindre la soirée</span></div>
              <div className="v60-tv__qr"><QRCodeCanvas value={shareUrl || `https://mixparty.app/party/${party.code}`} size={104} bgColor="#ffffff" fgColor="#090711" level="H" includeMargin /></div>
              <div className="v60-tv__metric"><Radio /><span>ÉNERGIE</span><b>{partyBrainEnergy}%</b><small>{partyBrainEnergy >= 75 ? "TRÈS ÉLEVÉE" : partyBrainEnergy >= 50 ? "ÉLEVÉE" : "MODÉRÉE"}</small></div>
              <div className="v60-tv__metric"><TrendingUp /><span>AMBIANCE</span><b>{partyBrainMood}</b><small>{partyBrainSecondaryMood || "MIXPARTY LIVE"}</small></div>
              <div className="v60-tv__metric"><UsersRound /><span>PARTICIPATION</span><b>{party.participants.length > 10 ? "TRÈS ÉLEVÉE" : party.participants.length > 4 ? "ÉLEVÉE" : "EN COURS"}</b><small>{party.participants.length}/{party.participants.length} ACTIFS</small></div>
            </footer>
          </section>
        )}

        <section
          className={`${activeMobileTab === "ranking" ? "block" : "hidden"} md:hidden`}
          aria-label="Classement MixParty en direct"
        >
          <div className="relative overflow-hidden rounded-[28px] border border-fuchsia-300/15 bg-[#090711]/96 shadow-[0_24px_80px_rgba(0,0,0,.42)]">
            <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_4%,rgba(236,72,153,.16),transparent_32%),radial-gradient(circle_at_8%_32%,rgba(124,58,237,.13),transparent_30%),radial-gradient(circle_at_92%_72%,rgba(249,115,22,.10),transparent_28%)]" />
            <div className="pointer-events-none absolute inset-0 opacity-[0.035] [background-image:linear-gradient(rgba(255,255,255,.8)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,.8)_1px,transparent_1px)] [background-size:46px_46px]" />

            <div className="relative px-4 pb-5 pt-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <span className="grid h-11 w-11 place-items-center rounded-2xl border border-pink-300/20 bg-gradient-to-br from-fuchsia-500/15 to-orange-400/10 text-pink-300 shadow-[0_0_24px_rgba(236,72,153,.12)]">
                    <Trophy className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-[9px] font-black uppercase tracking-[.18em] text-pink-300">
                      Classement en direct
                    </p>
                    <h2 className="font-[family:var(--font-exo-2)] text-xl font-black tracking-[-.03em] text-white">
                      La compétition est lancée
                    </h2>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={() => switchMobileTab("guests")}
                  className="rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-[9px] font-black text-white/50 transition active:bg-white/[0.08]"
                >
                  Invités
                </button>
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-300/15 bg-emerald-500/[0.06] px-2.5 py-1 text-[8px] font-black uppercase tracking-[.12em] text-emerald-300">
                  <span className="relative flex h-1.5 w-1.5">
                    <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-45" />
                    <span className="relative inline-flex h-1.5 w-1.5 rounded-full bg-emerald-400" />
                  </span>
                  Live
                </span>
                <p className="text-xs font-semibold text-white/38">
                  PartyScore provisoire · évolue avec les votes et les morceaux ajoutés.
                </p>
              </div>

              {liveRankingWithRank.length > 0 ? (
                <>
                  <div
                    className={`mt-5 grid items-end gap-2 ${
                      liveRankingWithRank.length === 1
                        ? "grid-cols-1"
                        : liveRankingWithRank.length === 2
                          ? "grid-cols-2"
                          : "grid-cols-3"
                    }`}
                  >
                    {(liveRankingWithRank.length === 1
                      ? [0]
                      : liveRankingWithRank.length === 2
                        ? [0, 1]
                        : [1, 0, 2]
                    ).map((podiumIndex) => {
                      const entry = liveRankingWithRank[podiumIndex];
                      if (!entry) {
                        return <div key={podiumIndex} className="h-[150px]" />;
                      }

                      const isWinner = podiumIndex === 0;
                      const podiumRank = entry.rank;
                      const badge =
                        entry.votesGiven > 0 && entry.votesGiven === liveRankingMaxVotesGiven
                          ? "Top voteur"
                          : entry.votesReceived > 0 && entry.votesReceived === liveRankingMaxVotesReceived
                            ? "Hitmaker"
                            : entry.songsAdded > 0 && entry.songsAdded === liveRankingMaxSongs
                              ? "Machine à sons"
                              : "En feu";

                      return (
                        <div
                          key={entry.id}
                          className={`relative flex flex-col items-center rounded-[22px] border px-2 pb-3 pt-4 text-center ${
                            isWinner
                              ? liveRankingWithRank.length === 1
                                ? "mx-auto min-h-[210px] w-full max-w-[260px] border-amber-300/40 bg-[linear-gradient(180deg,rgba(245,158,11,.15),rgba(236,72,153,.09),rgba(255,255,255,.025))] shadow-[0_0_46px_rgba(245,158,11,.16)]"
                                : "min-h-[188px] border-amber-300/35 bg-[linear-gradient(180deg,rgba(245,158,11,.13),rgba(236,72,153,.08),rgba(255,255,255,.025))] shadow-[0_0_38px_rgba(245,158,11,.12)]"
                              : "min-h-[165px] border-white/10 bg-white/[0.035]"
                          }`}
                        >
                          {isWinner ? (
                            <Crown
                              className={`absolute fill-amber-300 text-amber-300 drop-shadow-[0_0_12px_rgba(251,191,36,.55)] ${
                                liveRankingWithRank.length === 1
                                  ? "-top-7 h-11 w-11"
                                  : "-top-5 h-9 w-9"
                              }`}
                            />
                          ) : null}

                          <div
                            className={`relative grid overflow-hidden rounded-full border-2 ${
                              podiumRank === 1
                                ? liveRankingWithRank.length === 1
                                  ? "h-[92px] w-[92px] border-amber-300 shadow-[0_0_30px_rgba(251,191,36,.30)]"
                                  : "h-[76px] w-[76px] border-amber-300 shadow-[0_0_24px_rgba(251,191,36,.26)]"
                                : podiumRank === 2
                                  ? "h-[62px] w-[62px] border-violet-300/70"
                                  : "h-[62px] w-[62px] border-orange-300/70"
                            }`}
                          >
                            <img
                              src={entry.avatar || defaultAvatarForParticipant(entry.id)}
                              alt={`Avatar de ${entry.name}`}
                              className="h-full w-full object-cover"
                            />
                            <span
                              className={`absolute bottom-[-1px] left-1/2 grid h-6 min-w-6 -translate-x-1/2 place-items-center rounded-full border px-1 text-[10px] font-black ${
                                podiumRank === 1
                                  ? "border-amber-200 bg-amber-500 text-white"
                                  : podiumRank === 2
                                    ? "border-violet-200 bg-violet-600 text-white"
                                    : "border-orange-200 bg-orange-600 text-white"
                              }`}
                            >
                              {podiumRank}
                            </span>
                          </div>

                          <strong className="mt-3 max-w-full truncate text-[12px] font-black text-white">
                            {entry.name}
                          </strong>
                          <span
                            className={`mt-1 max-w-full truncate rounded-full border px-2.5 py-1 text-[7px] font-black ${
                              badge === "Top voteur"
                                ? "border-violet-300/25 bg-violet-500/[0.10] text-violet-200"
                                : badge === "Hitmaker"
                                  ? "border-pink-300/25 bg-pink-500/[0.10] text-pink-200"
                                  : badge === "Machine à sons"
                                    ? "border-cyan-300/25 bg-cyan-500/[0.10] text-cyan-200"
                                    : "border-orange-300/25 bg-orange-500/[0.10] text-orange-200"
                            }`}
                          >
                            {badge === "Top voteur"
                              ? "♥ Top voteur"
                              : badge === "Hitmaker"
                                ? "★ Hitmaker"
                                : badge === "Machine à sons"
                                  ? "♫ Machine à sons"
                                  : "⚡ En feu"}
                          </span>

                          <span className="mt-auto pt-3 text-[8px] font-bold text-white/35">
                            PartyScore
                          </span>
                          <strong className={`text-xl font-black ${isWinner ? "text-amber-300" : "text-white"}`}>
                            {entry.partyScore} 🔥
                          </strong>
                        </div>
                      );
                    })}
                  </div>

                  <div className="mt-4 grid grid-cols-3 gap-2">
                    <div className="rounded-[18px] border border-violet-300/15 bg-violet-500/[0.06] p-3">
                      <Heart className="h-5 w-5 text-violet-300" />
                      <span className="mt-2 block text-[8px] font-bold text-white/45">Votes donnés</span>
                      <strong className="mt-0.5 block text-xl font-black text-white">
                        {myLiveRanking?.votesGiven ?? 0}
                      </strong>
                    </div>

                    <div className="rounded-[18px] border border-pink-300/15 bg-pink-500/[0.06] p-3">
                      <TrendingUp className="h-5 w-5 text-pink-300" />
                      <span className="mt-2 block text-[8px] font-bold text-white/45">Votes reçus</span>
                      <strong className="mt-0.5 block text-xl font-black text-white">
                        {myLiveRanking?.votesReceived ?? 0}
                      </strong>
                    </div>

                    <div className="rounded-[18px] border border-orange-300/15 bg-orange-500/[0.06] p-3">
                      <Trophy className="h-5 w-5 text-orange-300" />
                      <span className="mt-2 block text-[8px] font-bold text-white/45">Mon classement</span>
                      <strong className="mt-0.5 block text-xl font-black text-white">
                        {myLiveRanking ? `#${myLiveRanking.rank}` : "—"}
                      </strong>
                    </div>
                  </div>

                  <div className="mt-4 overflow-hidden rounded-[22px] border border-white/10 bg-black/15">
                    {liveRankingWithRank.slice(3).map((entry) => (
                      <div
                        key={entry.id}
                        className="grid grid-cols-[34px_44px_minmax(0,1fr)_auto] items-center gap-2 border-b border-white/[0.06] px-3 py-3 last:border-b-0"
                      >
                        <span className="grid h-8 w-8 place-items-center rounded-full bg-white/[0.045] text-sm font-black text-white/70">
                          {entry.rank}
                        </span>
                        <img
                          src={entry.avatar || defaultAvatarForParticipant(entry.id)}
                          alt=""
                          className="h-10 w-10 rounded-full border border-white/10 object-cover"
                        />
                        <div className="min-w-0">
                          <strong className="block truncate text-sm font-black text-white/90">
                            {entry.name}
                          </strong>
                          <span className="mt-0.5 block text-[8px] font-bold text-white/30">
                            {entry.votesGiven} vote{entry.votesGiven > 1 ? "s" : ""} donné{entry.votesGiven > 1 ? "s" : ""} · {entry.songsAdded} son{entry.songsAdded > 1 ? "s" : ""}
                          </span>
                        </div>
                        <div className="text-right">
                          <span className="block text-[8px] font-bold text-white/35">PartyScore</span>
                          <strong className="text-lg font-black text-white">{entry.partyScore} 🔥</strong>
                        </div>
                      </div>
                    ))}

                    {liveRankingWithRank.length <= 3 ? (
                      <div className="px-4 py-4 text-center">
                        <p className="text-[10px] font-semibold text-white/32">
                          {liveRankingWithRank.length === 1
                            ? "Le podium est à toi pour l’instant 👑"
                            : liveRankingWithRank.length === 2
                              ? "Encore une place à prendre sur le podium 🏆"
                              : "Le podium est complet · le classement continue en direct."}
                        </p>
                        {liveRankingWithRank.length < 3 ? (
                          <p className="mt-1 text-[8px] font-bold text-white/18">
                            Les nouveaux participants apparaîtront automatiquement ici.
                          </p>
                        ) : null}
                      </div>
                    ) : null}
                  </div>
                </>
              ) : (
                <div className="mt-5 rounded-[22px] border border-white/10 bg-white/[0.03] px-4 py-8 text-center">
                  <Trophy className="mx-auto h-7 w-7 text-white/20" />
                  <p className="mt-3 text-sm font-black text-white/60">
                    Le classement se prépare
                  </p>
                  <p className="mt-1 text-[10px] font-semibold text-white/30">
                    Il apparaîtra dès que les participants rejoignent la soirée.
                  </p>
                </div>
              )}
            </div>
          </div>
        </section>

        <section
          className={`${activeMobileTab === "profile" ? "block" : "hidden"} md:hidden`}
          aria-label="Mon profil MixParty"
        >
          <div className="overflow-hidden rounded-[26px] border border-fuchsia-300/15 bg-[#0b0813]/95 shadow-[0_20px_70px_rgba(0,0,0,.35)]">
            <div className="flex items-center justify-between gap-3 border-b border-white/[0.07] bg-gradient-to-r from-violet-500/[0.08] via-fuchsia-500/[0.08] to-orange-400/[0.05] px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="grid h-9 w-9 place-items-center rounded-2xl border border-fuchsia-300/15 bg-fuchsia-500/10 text-fuchsia-200">
                  <UserRound className="h-4 w-4" />
                </span>
                <div>
                  <p className="text-[9px] font-black uppercase tracking-[0.18em] text-fuchsia-300">
                    Compte MixParty
                  </p>
                  <p className="text-sm font-black text-white">Mon profil</p>
                </div>
              </div>

              <button
                type="button"
                onClick={() => switchMobileTab("playback")}
                className="rounded-xl border border-white/10 bg-white/[0.05] px-3 py-2 text-[10px] font-black text-white/55"
              >
                Retour soirée
              </button>
            </div>

            <iframe
              src="/profile?embedded=1"
              title="Mon profil MixParty"
              className="h-[calc(100dvh-190px)] min-h-[620px] w-full border-0 bg-[#070711]"
            />
          </div>
        </section>

        <footer className="mt-8 hidden border-t border-white/[0.07] py-8 text-center md:block">

          <div className="flex items-center justify-center gap-3">

            <img src="/branding/icon.png" alt="" aria-hidden="true" className="h-11 w-11 object-contain" />

            <span className="-skew-x-6 font-[family:var(--font-exo-2)] text-lg font-black tracking-[0.16em]">
              <span className="text-white">MIX</span><span className="bg-gradient-to-r from-purple-400 via-pink-400 to-orange-400 bg-clip-text text-transparent">PARTY</span>
            </span>

          </div>

          <p className="mt-3 text-sm text-white/30">
            La musique de la soirée appartient à tout le monde.
          </p>

        </footer>

        <nav className={`v54-mobile-nav fixed inset-x-2 bottom-3 z-50 grid ${KARAOKE_ENABLED ? "grid-cols-6" : "grid-cols-5"} gap-0.5 rounded-[22px] border border-white/12 bg-[#11111d]/95 p-1.5 shadow-[0_18px_60px_rgba(0,0,0,0.55)] backdrop-blur-2xl md:hidden`} aria-label="Navigation de la soirée">
          {[
            { id: "playback", label: "Lecture", Icon: Music4 },
            { id: "add", label: "Ajouter", Icon: Plus },
            ...(KARAOKE_ENABLED
              ? [{ id: "karaoke", label: "Karaoké", Icon: Mic2 }]
              : []),
            { id: "queue", label: "File", Icon: ListMusic },
            { id: "ranking", label: "Classement", Icon: Trophy },
            { id: "profile", label: "Profil", Icon: UserRound },
          ].map(({ id, label, Icon }) => {
            const active = activeMobileTab === id;
            return (
              <button
                key={id}
                type="button"
                onClick={() =>
                  switchMobileTab(
                    id as "playback" | "add" | "karaoke" | "queue" | "ranking" | "guests" | "profile",
                  )
                }
                className={`v54-mobile-nav__item flex min-w-0 flex-col items-center justify-center gap-1 rounded-[17px] px-0.5 py-2.5 text-[9px] font-black transition ${active ? "v54-mobile-nav__item--active bg-gradient-to-br from-purple-600 via-pink-500 to-orange-400 text-white shadow-[0_8px_24px_rgba(168,85,247,0.28)]" : "text-white/45 active:bg-white/[0.06]"}`}
                aria-current={active ? "page" : undefined}
              >
                <Icon className="h-5 w-5" />
                <span className="w-full truncate text-center">{label}</span>
              </button>
            );
          })}
        </nav>

      </div>

      <div className="pointer-events-none fixed inset-0 opacity-[0.025] [background-image:linear-gradient(rgba(255,255,255,0.8)_1px,transparent_1px),linear-gradient(90deg,rgba(255,255,255,0.8)_1px,transparent_1px)] [background-size:64px_64px]" />

      <style jsx>{`
        @keyframes mixpartyEqualizer {
          0%, 100% { transform: scaleY(0.35); opacity: 0.45; }
          50% { transform: scaleY(1); opacity: 1; }
        }

        @keyframes partyButtonGlow {
          0%, 100% { filter: brightness(1); box-shadow: 0 16px 38px var(--action-shadow), inset 0 1px 0 rgba(255,255,255,.25); }
          50% { filter: brightness(1.14); box-shadow: 0 20px 52px var(--action-shadow), 0 0 28px var(--action-glow), inset 0 1px 0 rgba(255,255,255,.38); }
        }

        @keyframes partyButtonShine {
          0%, 62% { transform: translateX(-160%) skewX(-22deg); opacity: 0; }
          72% { opacity: .9; }
          100% { transform: translateX(260%) skewX(-22deg); opacity: 0; }
        }

        @keyframes partyIconFloat {
          0%, 100% { transform: translateY(0) rotate(0deg); }
          50% { transform: translateY(-2px) rotate(-4deg); }
        }

        @keyframes partySearchSpin {
          to { transform: rotate(360deg); }
        }

        .party-action {
          --action-shadow: rgba(168, 85, 247, .32);
          --action-glow: rgba(236, 72, 153, .28);
          position: relative;
          isolation: isolate;
          overflow: hidden;
          border: 1px solid rgba(255,255,255,.24);
          background-size: 180% 180%;
          font-family: var(--font-exo-2), sans-serif;
          font-weight: 900;
          letter-spacing: .035em;
          text-shadow: 0 1px 12px rgba(255,255,255,.22);
          transform: translateZ(0);
          animation: partyButtonGlow 3.2s ease-in-out infinite;
          transition: transform .22s ease, filter .22s ease, border-color .22s ease;
        }

        .party-action--purple {
          background-image: linear-gradient(115deg, #7c3aed 0%, #d946ef 45%, #f97316 100%);
        }

        .party-action--orange {
          --action-shadow: rgba(249, 115, 22, .34);
          --action-glow: rgba(244, 63, 94, .3);
          background-image: linear-gradient(115deg, #f97316 0%, #f43f5e 52%, #a855f7 100%);
        }

        .party-action::after {
          content: "";
          position: absolute;
          inset: 1px;
          z-index: -1;
          border-radius: inherit;
          background: linear-gradient(180deg, rgba(255,255,255,.16), transparent 42%);
          pointer-events: none;
        }

        .party-action:hover {
          transform: translateY(-3px) scale(1.025);
          filter: brightness(1.16) saturate(1.1);
          border-color: rgba(255,255,255,.42);
        }

        .party-action:active {
          transform: translateY(0) scale(.975);
        }

        .party-action__content {
          position: relative;
          z-index: 2;
        }

        .party-action__shine {
          position: absolute;
          top: -45%;
          bottom: -45%;
          left: -35%;
          width: 28%;
          z-index: 1;
          background: linear-gradient(90deg, transparent, rgba(255,255,255,.75), transparent);
          filter: blur(2px);
          animation: partyButtonShine 4.1s ease-in-out infinite;
          pointer-events: none;
        }

        .party-action__icon {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          filter: drop-shadow(0 0 7px rgba(255,255,255,.42));
          animation: partyIconFloat 1.7s ease-in-out infinite;
        }

        .party-action:hover .party-action__icon {
          transform: translateX(2px) scale(1.12);
        }

        .party-action__icon--spin {
          animation: partySearchSpin .8s linear infinite;
        }

        @keyframes votePop {
          0% { transform: translateY(0) scale(1); }
          38% { transform: translateY(-3px) scale(1.12) rotate(-1deg); }
          100% { transform: translateY(0) scale(1); }
        }

        @keyframes votePlus {
          0% { opacity: 0; transform: translate(-50%, 5px) scale(.65); }
          30% { opacity: 1; }
          100% { opacity: 0; transform: translate(-50%, -34px) scale(1.15); }
        }

        @keyframes suggestionOrb {
          0%, 100% { transform: rotate(-3deg) scale(1); box-shadow: 0 0 22px rgba(34,211,238,.08); }
          50% { transform: rotate(3deg) scale(1.06); box-shadow: 0 0 34px rgba(168,85,247,.2); }
        }

        .vote-button {
          position: relative;
          overflow: visible;
          border-radius: 1rem;
          border: 1px solid rgba(216,180,254,.28);
          background: linear-gradient(115deg, rgba(124,58,237,.95), rgba(217,70,239,.92), rgba(244,63,94,.9));
          padding: .75rem 1rem;
          font-family: var(--font-exo-2), sans-serif;
          font-size: .875rem;
          font-weight: 900;
          box-shadow: 0 12px 28px rgba(168,85,247,.22), inset 0 1px 0 rgba(255,255,255,.2);
          transition: transform .2s ease, filter .2s ease, box-shadow .2s ease;
        }

        .vote-button:hover { transform: translateY(-2px) scale(1.04); filter: brightness(1.13); box-shadow: 0 16px 38px rgba(217,70,239,.32); }
        .vote-button:active { transform: scale(.94); }
        .vote-button--compact { padding: .3rem .75rem; border-radius: 999px; font-size: .75rem; }
        .vote-button--burst { animation: votePop .55s cubic-bezier(.2,.9,.2,1); }
        .vote-button__plus { position: absolute; left: 50%; top: 0; pointer-events: none; opacity: 0; font-size: .75rem; font-weight: 1000; color: #f0abfc; text-shadow: 0 0 12px rgba(236,72,153,.85); }
        .vote-button--burst .vote-button__plus { animation: votePlus .7s ease-out; }
        .vote-button__glow { position: absolute; inset: -8px; z-index: -1; border-radius: inherit; background: radial-gradient(circle, rgba(217,70,239,.3), transparent 65%); filter: blur(10px); }

        .suggestion-orb { animation: suggestionOrb 3.2s ease-in-out infinite; }
        .suggestion-card { transition: transform .25s ease, border-color .25s ease, background .25s ease; }
        .suggestion-card:hover { transform: translateY(-3px); border-color: rgba(103,232,249,.26); background: rgba(255,255,255,.055); }
        .suggestion-add { display: inline-flex; align-items: center; gap: .4rem; border: 1px solid rgba(255,255,255,.13); background: linear-gradient(115deg, rgba(8,145,178,.45), rgba(124,58,237,.65), rgba(217,70,239,.58)); box-shadow: 0 10px 26px rgba(124,58,237,.16); transition: transform .2s ease, filter .2s ease; }
        .suggestion-add:hover { transform: translateY(-2px); filter: brightness(1.18); }
        .suggestion-add:disabled { opacity: .55; cursor: wait; }


        @keyframes desktopLiveWave {
          0%, 100% { transform: scaleY(.45); opacity: .45; }
          50% { transform: scaleY(1); opacity: 1; }
        }

        /* File d'attente : sécurité anti-débordement mobile.
           Même un titre extrêmement long ne peut plus élargir la page ni pousser le vote hors écran. */
        .v53-queue-panel,
        .v53-queue-list,
        .v53-queue-item {
          width: 100%;
          min-width: 0;
          max-width: 100%;
        }

        .v53-queue-list,
        .v53-queue-item {
          overflow-x: hidden;
        }

        .v53-queue-item > * {
          min-width: 0;
          max-width: 100%;
        }

        .v53-queue-title {
          max-width: 100%;
          overflow-wrap: anywhere;
          word-break: break-word;
        }

        .v53-queue-artist,
        .v53-queue-added {
          max-width: 100%;
          overflow: hidden;
        }

        .v53-queue-actions {
          flex-shrink: 0;
        }

        /* =========================================================
           DESKTOP — GLOWUP V9
           Console DJ / File / Recherche / PartyBrain / Sidebar
           ========================================================= */
        @media (min-width: 1024px) {
          .desktop-main-column,
          .desktop-side-column {
            position: relative;
          }

          /* Profondeur générale */
          .desktop-main-column > section,
          .desktop-main-column > div,
          .desktop-side-column > section,
          .desktop-side-column > div {
            transition:
              border-color .22s ease,
              background-color .22s ease,
              box-shadow .22s ease,
              transform .22s ease;
          }

          /* Console DJ */
          .dj-console-shell {
            position: relative;
            overflow: hidden;
            border-color: rgba(255,255,255,.10) !important;
            background:
              radial-gradient(circle at 18% 0%, rgba(168,85,247,.16), transparent 34%),
              radial-gradient(circle at 88% 12%, rgba(236,72,153,.10), transparent 32%),
              linear-gradient(145deg, rgba(22,14,38,.97), rgba(9,7,18,.985)) !important;
            box-shadow:
              0 28px 80px rgba(0,0,0,.34),
              inset 0 1px 0 rgba(255,255,255,.055);
          }

          .dj-console-shell::before {
            content: "";
            position: absolute;
            inset: 0;
            pointer-events: none;
            background:
              linear-gradient(120deg, transparent 0 28%, rgba(255,255,255,.035) 38%, transparent 48% 100%);
            opacity: .5;
          }

          .dj-console-cover {
            border: 1px solid rgba(255,255,255,.10);
            box-shadow:
              0 22px 60px rgba(0,0,0,.34),
              0 0 40px rgba(168,85,247,.08);
          }

          /* File d'attente */
          .desktop-main-column [aria-label="File d’attente"],
          .desktop-main-column [aria-label="File d'attente"] {
            border-color: rgba(255,255,255,.085);
            background:
              radial-gradient(circle at 92% 0%, rgba(244,63,94,.08), transparent 30%),
              linear-gradient(145deg, rgba(19,13,31,.97), rgba(10,8,18,.985));
            box-shadow:
              0 24px 64px rgba(0,0,0,.28),
              inset 0 1px 0 rgba(255,255,255,.04);
          }

          .desktop-main-column [aria-label="File d’attente"] article,
          .desktop-main-column [aria-label="File d'attente"] article {
            border-color: rgba(255,255,255,.075) !important;
            background:
              linear-gradient(135deg, rgba(255,255,255,.045), rgba(255,255,255,.018)) !important;
            box-shadow: inset 0 1px 0 rgba(255,255,255,.025);
          }

          .desktop-main-column [aria-label="File d’attente"] article:hover,
          .desktop-main-column [aria-label="File d'attente"] article:hover {
            transform: translateY(-1px);
            border-color: rgba(232,121,249,.18) !important;
            box-shadow:
              0 14px 34px rgba(0,0,0,.20),
              inset 0 1px 0 rgba(255,255,255,.04);
          }

          .desktop-queue-heart {
            box-shadow:
              inset 0 1px 0 rgba(255,255,255,.04),
              0 8px 22px rgba(0,0,0,.22);
          }

          .desktop-queue-heart:hover {
            transform: translateY(-1px) scale(1.03);
          }

          /* Recherche & inspiration */
          .desktop-unified-search > div:first-child {
            padding: 0 4px 2px;
          }

          .desktop-unified-search > section,
          .desktop-unified-search > div:not(:first-child) {
            border-color: rgba(255,255,255,.08) !important;
          }

          .desktop-unified-search input {
            background:
              linear-gradient(180deg, rgba(5,5,12,.74), rgba(12,8,22,.82)) !important;
            border-color: rgba(255,255,255,.095) !important;
            box-shadow:
              inset 0 1px 0 rgba(255,255,255,.03),
              0 12px 30px rgba(0,0,0,.18);
          }

          .desktop-unified-search input:focus {
            border-color: rgba(232,121,249,.34) !important;
            box-shadow:
              0 0 0 4px rgba(217,70,239,.07),
              0 18px 40px rgba(0,0,0,.22),
              inset 0 1px 0 rgba(255,255,255,.04);
          }

          .desktop-unified-search button {
            transition:
              transform .18s ease,
              border-color .18s ease,
              background-color .18s ease,
              box-shadow .18s ease;
          }

          .desktop-unified-search button:hover {
            transform: translateY(-1px);
          }

          .desktop-unified-search img {
            box-shadow: 0 8px 24px rgba(0,0,0,.24);
          }

          /* PartyBrain en bas */
          .v6-intelligence-suite {
            position: relative;
            overflow: hidden;
            border-color: rgba(34,211,238,.14) !important;
            background:
              radial-gradient(circle at 0% 0%, rgba(34,211,238,.10), transparent 30%),
              radial-gradient(circle at 100% 0%, rgba(168,85,247,.12), transparent 34%),
              linear-gradient(145deg, rgba(10,18,29,.97), rgba(12,8,22,.985)) !important;
            box-shadow:
              0 26px 70px rgba(0,0,0,.30),
              inset 0 1px 0 rgba(255,255,255,.045);
          }

          .v6-intelligence-suite::before {
            content: "";
            position: absolute;
            inset: 0;
            pointer-events: none;
            background:
              linear-gradient(110deg, transparent 0 42%, rgba(255,255,255,.025) 50%, transparent 58% 100%);
          }

          /* Sidebar */
          .desktop-side-column > * {
            border-color: rgba(255,255,255,.08) !important;
            box-shadow:
              0 22px 56px rgba(0,0,0,.25),
              inset 0 1px 0 rgba(255,255,255,.035);
          }

          .desktop-side-column > *:hover {
            border-color: rgba(232,121,249,.14) !important;
          }

          /* Micro-interactions */
          .desktop-main-column button,
          .desktop-side-column button,
          .desktop-main-column a,
          .desktop-side-column a {
            -webkit-tap-highlight-color: transparent;
          }

          .desktop-main-column button:active,
          .desktop-side-column button:active,
          .desktop-main-column a:active,
          .desktop-side-column a:active {
            transform: scale(.985);
          }
        }

        @media (min-width: 1440px) {
          .desktop-main-column {
            gap: 28px;
          }

          .desktop-side-column {
            gap: 24px;
          }
        }

        /* =========================================================
           DESKTOP — RECHERCHE & INSPIRATION UNIFIEE AVEC MOBILE
           ========================================================= */
        @media (min-width: 768px) {
          .desktop-main-column [aria-label="Rechercher une musique"] {
            width: 100%;
            min-width: 0;
          }

          .desktop-main-column [aria-label="Rechercher une musique"] input {
            min-height: 64px;
            font-size: 17px;
          }

          .desktop-main-column [aria-label="Rechercher une musique"] button {
            -webkit-tap-highlight-color: transparent;
          }

          .desktop-main-column [aria-label="Rechercher une musique"] button:active {
            transform: scale(.985);
          }

          .desktop-unified-search {
            font-size: 15px;
          }

          .desktop-unified-search > div:first-child h2 {
            font-size: clamp(28px, 2vw, 36px);
            line-height: 1.08;
          }

          .desktop-unified-search .no-scrollbar {
            padding-bottom: 8px;
          }
        }

        @media (min-width: 1280px) {
          .desktop-unified-search {
            gap: 24px;
          }
        }

        /* =========================================================
           YOUTUBE COMPLIANCE — DESKTOP / TV
           Le player reste visible et sans overlay MixParty.
           ========================================================= */
        @media (min-width: 768px) {
          .yt-compliance-desktop-player {
            position: relative;
            width: 100%;
            min-width: 200px;
            min-height: 270px;
            aspect-ratio: 16 / 9;
            overflow: hidden;
            background: #000;
          }

          .yt-compliance-desktop-player .mixparty-youtube-host,
          .yt-compliance-desktop-player .mixparty-youtube-host iframe {
            width: 100% !important;
            height: 100% !important;
            min-width: 200px !important;
            min-height: 200px !important;
            max-width: none !important;
            max-height: none !important;
          }

          .yt-compliance-tv-player {
            position: relative;
            width: min(46vw, 760px);
            min-width: 480px;
            aspect-ratio: 16 / 9;
            overflow: visible;
            background: transparent;
          }

          .yt-compliance-tv-player__frame {
            position: relative;
            z-index: 2;
            width: 100%;
            height: 100%;
            min-width: 480px;
            min-height: 270px;
            overflow: hidden;
            border-radius: 24px;
            background: #000;
            box-shadow: 0 24px 70px rgba(0,0,0,.45);
          }

          .yt-compliance-tv-player__frame .mixparty-youtube-host,
          .yt-compliance-tv-player__frame .mixparty-youtube-host iframe {
            width: 100% !important;
            height: 100% !important;
            min-width: 480px !important;
            min-height: 270px !important;
            max-width: none !important;
            max-height: none !important;
          }

          /* Aucun effet MixParty ne doit recouvrir le lecteur YouTube. */
          .yt-compliance-desktop-player::before,
          .yt-compliance-desktop-player::after,
          .yt-compliance-tv-player__frame::before,
          .yt-compliance-tv-player__frame::after {
            display: none !important;
            content: none !important;
          }
        }

        /* =========================================================
           MOBILE — POLISH FINAL / APP NATIVE UNIFIEE
           Lecture / Ajouter / File / Classement / Profil
           ========================================================= */
        @media (max-width: 767px) {
          .v54-mobile-tab-shell {
            width: 100%;
            min-width: 0;
            max-width: 100%;
            animation: v54-native-tab-in 220ms cubic-bezier(.22,1,.36,1) both;
          }

          .v54-mobile-tab-shell > * {
            min-width: 0;
            max-width: 100%;
          }

          .v54-mobile-tab-shell :is(
            article,
            section,
            .premium-glass-card,
            [class*="rounded-[2"],
            [class*="rounded-[3"]
          ) {
            -webkit-tap-highlight-color: transparent;
          }

          /* Même respiration verticale d'un onglet à l'autre. */
          .v54-mobile-playback-section,
          .v54-mobile-add-section,
          .v54-mobile-queue-section,
          .v54-mobile-ranking-section,
          .v54-mobile-profile-section {
            padding-top: 2px;
            padding-bottom: 4px;
          }

          /* Cartes principales : même rayon, bordure et profondeur. */
          .v54-mobile-tab-shell .premium-glass-card,
          .v54-mobile-tab-shell [class*="rounded-[28px]"],
          .v54-mobile-tab-shell [class*="rounded-[30px]"] {
            border-color: rgba(255,255,255,.075);
            box-shadow:
              0 18px 48px rgba(0,0,0,.26),
              inset 0 1px 0 rgba(255,255,255,.045);
          }

          /* Boutons tactiles : gabarit cohérent et réponse "native". */
          .v54-mobile-tab-shell button:not([class*="h-[54px]"]):not([class*="h-[48px]"]),
          .v54-mobile-tab-shell a[role="button"] {
            min-height: 44px;
          }

          .v54-mobile-tab-shell button,
          .v54-mobile-tab-shell a {
            -webkit-tap-highlight-color: transparent;
          }

          .v54-mobile-tab-shell button:active,
          .v54-mobile-tab-shell a:active {
            transform: scale(.985);
          }

          /* Titres/labels : même rythme typographique. */
          .v54-mobile-tab-shell h1,
          .v54-mobile-tab-shell h2,
          .v54-mobile-tab-shell h3 {
            letter-spacing: -.018em;
          }

          .v54-mobile-tab-shell p,
          .v54-mobile-tab-shell span {
            text-rendering: optimizeLegibility;
          }

          /* Champs de recherche / inputs : même sensation d'interface. */
          .v54-mobile-tab-shell input,
          .v54-mobile-tab-shell textarea,
          .v54-mobile-tab-shell select {
            min-height: 46px;
            border-radius: 16px;
            border-color: rgba(255,255,255,.09);
            background-color: rgba(7,6,15,.46);
            box-shadow: inset 0 1px 0 rgba(255,255,255,.025);
          }

          .v54-mobile-tab-shell input:focus,
          .v54-mobile-tab-shell textarea:focus,
          .v54-mobile-tab-shell select:focus {
            outline: none;
            border-color: rgba(216,180,254,.32);
            box-shadow:
              0 0 0 3px rgba(168,85,247,.08),
              inset 0 1px 0 rgba(255,255,255,.035);
          }

          /* Les rails horizontaux ont le même "snap" visuel. */
          .v54-mobile-tab-shell [data-mixparty-horizontal-scroll="true"] {
            scrollbar-width: none;
            -webkit-overflow-scrolling: touch;
            scroll-behavior: smooth;
            overscroll-behavior-x: contain;
          }

          .v54-mobile-tab-shell [data-mixparty-horizontal-scroll="true"]::-webkit-scrollbar {
            display: none;
          }

          /* File / Classement : lignes avec le même volume tactile. */
          .v54-mobile-queue-section button,
          .v54-mobile-ranking-section button {
            border-radius: 18px;
          }

          /* Profil : évite l'impression "page web embarquée". */
          .v54-mobile-profile-section {
            overflow-x: clip;
          }

          .v54-mobile-profile-section > div {
            max-width: 100%;
          }
        }

        @keyframes v54-native-tab-in {
          from {
            opacity: .72;
            transform: translateY(4px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .v54-mobile-tab-shell {
            animation: none !important;
          }

          .v54-mobile-tab-shell button:active,
          .v54-mobile-tab-shell a:active {
            transform: none !important;
          }
        }

        /* =========================================================
           MOBILE — POLISH LECTURE EN COURS
           320 px -> grands Android/iPhone + paysage
           ========================================================= */
        @media (max-width: 767px) {
          .v54-mobile-playback-section,
          .v54-mobile-playback-stack,
          .v54-mobile-now-card,
          .v54-mobile-now-head,
          .v54-mobile-progress,
          .v54-mobile-mini-player {
            width: 100%;
            min-width: 0;
            max-width: 100%;
          }

          .v54-mobile-video-shell {
            width: 100%;
            max-width: min(430px, 100%);
          }

          /* DJ uniquement : le même iframe YouTube reste réellement visible
             lorsqu'on quitte l'onglet Lecture. On ne recrée pas de second player. */
          .v54-mobile-playback-floating {
            position: fixed !important;
            right: max(10px, env(safe-area-inset-right)) !important;
            bottom: calc(88px + env(safe-area-inset-bottom)) !important;
            z-index: 80 !important;

            /* Le conteneur flottant lui-même porte maintenant les dimensions.
               C'est plus robuste sur iOS/Safari et Android/Chrome qu'un enfant
               fixed placé dans un parent 0x0. */
            display: block !important;
            width: 220px !important;
            height: 200px !important;
            min-width: 220px !important;
            min-height: 200px !important;
            max-width: 220px !important;
            max-height: 200px !important;
            margin: 0 !important;
            padding: 0 !important;
            overflow: visible !important;
            isolation: isolate;
          }

          .v54-mobile-playback-floating.v54-mobile-playback-floating--positioned {
            left: var(--mixparty-floating-left) !important;
            top: var(--mixparty-floating-top) !important;
            right: auto !important;
            bottom: auto !important;
          }

          .v54-mobile-floating-drag-handle {
            position: absolute;
            top: -32px;
            right: 0;
            z-index: 4;
            display: inline-flex;
            height: 27px;
            align-items: center;
            gap: 6px;
            border: 1px solid rgba(255,255,255,.12);
            border-radius: 999px;
            background: rgba(13,10,24,.94);
            padding: 0 9px;
            color: rgba(255,255,255,.78);
            font-size: 10px;
            font-weight: 900;
            letter-spacing: .02em;
            box-shadow: 0 8px 24px rgba(0,0,0,.34);
            backdrop-filter: blur(12px);
            -webkit-backdrop-filter: blur(12px);
            touch-action: none;
            user-select: none;
            -webkit-user-select: none;
            cursor: grab;
          }

          .v54-mobile-floating-drag-handle:active {
            cursor: grabbing;
            transform: scale(.98);
          }

          .v54-mobile-floating-drag-grip {
            display: inline-flex;
            align-items: center;
            gap: 2px;
          }

          .v54-mobile-floating-drag-grip i {
            display: block;
            width: 3px;
            height: 3px;
            border-radius: 999px;
            background: currentColor;
            opacity: .72;
          }

          .v54-mobile-playback-floating .v54-mobile-playback-stack {
            width: 100% !important;
            height: 100% !important;
            min-width: 0 !important;
            margin: 0 !important;
          }

          .v54-mobile-playback-floating
            .v54-mobile-playback-stack
            > :not(.v54-mobile-video-shell) {
            display: none !important;
          }

          .v54-mobile-video-shell--floating {
            position: relative !important;
            inset: auto !important;
            z-index: 1 !important;
            width: 100% !important;
            height: 100% !important;
            min-width: 200px !important;
            min-height: 200px !important;
            max-width: 100% !important;
            max-height: 100% !important;
            margin: 0 !important;
            border-radius: 18px !important;
            background: #000 !important;
            overflow: hidden !important;
            box-shadow:
              0 18px 54px rgba(0,0,0,.58),
              0 0 0 1px rgba(255,255,255,.08) !important;
          }

          .v54-mobile-video-shell--floating > div {
            width: 100% !important;
            height: 100% !important;
            aspect-ratio: auto !important;
          }

          .v54-mobile-video-shell--floating .mixparty-youtube-host,
          .v54-mobile-video-shell--floating .mixparty-youtube-host iframe {
            width: 100% !important;
            height: 100% !important;
            min-width: 200px !important;
            min-height: 200px !important;
            max-width: none !important;
            max-height: none !important;
          }

          .v54-mobile-song-title,
          .v54-mobile-song-artist,
          .v54-mobile-mini-title {
            min-width: 0;
            max-width: 100%;
            overflow-wrap: anywhere;
          }

          .v54-mobile-dj-controls {
            width: 100%;
            min-width: 0;
          }

          .v54-mobile-dj-control {
            min-width: 0;
            max-width: 100%;
            white-space: nowrap;
          }
        }

        @media (max-width: 359px) {
          .v54-mobile-playback-floating {
            right: max(8px, env(safe-area-inset-right)) !important;
            width: 200px !important;
            height: 200px !important;
            min-width: 200px !important;
            min-height: 200px !important;
            max-width: 200px !important;
            max-height: 200px !important;
          }

          .v54-mobile-now-card {
            padding: .78rem !important;
            border-radius: 1.35rem !important;
          }

          .v54-mobile-now-head {
            gap: .62rem !important;
          }

          .v54-mobile-now-cover {
            width: 54px !important;
            height: 54px !important;
            border-radius: 15px !important;
          }

          .v54-mobile-song-title {
            font-size: 14px !important;
          }

          .v54-mobile-song-artist {
            font-size: 9px !important;
          }

          .v54-mobile-vote-pill {
            height: 46px !important;
            min-width: 48px !important;
            padding-left: .55rem !important;
            padding-right: .55rem !important;
          }

          .v54-mobile-vote-pill strong {
            font-size: 15px !important;
          }

          .v54-mobile-dj-controls {
            gap: .48rem !important;
          }

          .v54-mobile-dj-control {
            height: 44px !important;
            padding-left: .5rem !important;
            padding-right: .5rem !important;
          }

          .v54-mobile-dj-control-label {
            display: none;
          }

          .v54-mobile-mini-player {
            gap: .55rem !important;
            padding-left: .55rem !important;
            padding-right: .55rem !important;
          }
        }

        @media (min-width: 430px) and (max-width: 767px) {
          .v54-mobile-video-shell {
            max-width: 440px;
          }

          .v54-mobile-now-card {
            padding: 1.1rem !important;
          }

          .v54-mobile-now-cover {
            width: 72px !important;
            height: 72px !important;
          }

          .v54-mobile-song-title {
            font-size: 18px !important;
          }
        }

        @media (max-width: 767px) and (orientation: landscape) {
          .v54-mobile-playback-floating {
            right: max(10px, env(safe-area-inset-right)) !important;
            bottom: calc(82px + env(safe-area-inset-bottom)) !important;
            width: 220px !important;
            height: 200px !important;
            min-width: 220px !important;
            min-height: 200px !important;
          }

          .v54-mobile-playback-section {
            padding-left: max(.25rem, env(safe-area-inset-left));
            padding-right: max(.25rem, env(safe-area-inset-right));
          }

          .v54-mobile-video-shell {
            max-width: min(430px, 74vw);
          }

          .v54-mobile-now-card {
            max-width: 680px;
            margin-left: auto;
            margin-right: auto;
          }

          .v54-mobile-now-cover {
            width: 58px !important;
            height: 58px !important;
          }

          .v54-mobile-progress {
            padding-top: .55rem !important;
            padding-bottom: .55rem !important;
          }

          .v54-mobile-dj-controls {
            max-width: 430px;
            margin-left: auto;
            margin-right: auto;
          }
        }

        @media (max-width: 767px) {
          .v54-karaoke-mobile-active .premium-glass-card::before,
          .v54-karaoke-mobile-active .premium-glass-card::after {
            animation: none !important;
            display: none !important;
          }

          .v54-karaoke-mobile-active .premium-glass-card {
            backdrop-filter: none !important;
            -webkit-backdrop-filter: none !important;
            box-shadow: 0 18px 48px rgba(0,0,0,.22) !important;
          }

          .v54-karaoke-mobile-active details,
          .v54-karaoke-mobile-active [data-karaoke-artist-folder="true"] {
            content-visibility: auto;
            contain-intrinsic-size: 76px;
          }
        }

        @media (max-width: 767px) {
          .v54-mobile-app,
          .v54-mobile-content,
          .desktop-party-grid,
          .desktop-main-column,
          .desktop-side-column,
          .premium-glass-card {
            width: 100%;
            min-width: 0;
            max-width: 100%;
          }

          .v54-mobile-app,
          .v54-mobile-content {
            overflow-x: clip;
          }

          .v53-queue-item {
            width: 100%;
            min-width: 0;
            max-width: 100%;
          }

          .v53-queue-item button,
          .v53-queue-item img,
          .v53-queue-item div {
            min-width: 0;
          }

          .vote-button {
            max-width: 100%;
          }
        }

        @media (max-width: 639px) {
          .v53-queue-item {
            grid-template-columns: auto auto minmax(0, 1fr) !important;
            column-gap: .65rem !important;
            align-items: start !important;
            overflow: hidden !important;
          }

          .v53-queue-rank,
          .v53-queue-cover {
            flex-shrink: 0;
          }

          .v53-queue-title {
            display: -webkit-box;
            -webkit-line-clamp: 2;
            -webkit-box-orient: vertical;
            overflow: hidden;
            white-space: normal !important;
          }
        }

        @media (min-width: 768px) {
          .desktop-topbar {
            min-height: 104px;
            padding: 0 1rem;
            border-bottom: 1px solid rgba(255,255,255,.07);
          }

          .desktop-command-deck {
            position: relative;
          }

          .desktop-command-card {
            position: relative;
            min-height: 104px;
            overflow: hidden;
            border: 1px solid rgba(255,255,255,.09);
            border-radius: 24px;
            padding: 1.15rem 1.25rem;
            background: linear-gradient(145deg, rgba(255,255,255,.07), rgba(255,255,255,.025));
            box-shadow: 0 20px 55px rgba(0,0,0,.2), inset 0 1px 0 rgba(255,255,255,.08);
            backdrop-filter: blur(22px);
          }

          .desktop-command-card::after {
            content: "";
            position: absolute;
            inset: auto -15% -65% 20%;
            height: 130px;
            border-radius: 999px;
            background: radial-gradient(circle, rgba(168,85,247,.18), transparent 68%);
            pointer-events: none;
          }

          .desktop-command-card--hero {
            display: flex;
            align-items: center;
            justify-content: space-between;
            background: linear-gradient(130deg, rgba(124,58,237,.2), rgba(236,72,153,.12) 54%, rgba(249,115,22,.15));
            border-color: rgba(216,180,254,.16);
          }

          .desktop-command-label {
            font-size: .65rem;
            font-weight: 900;
            letter-spacing: .2em;
            text-transform: uppercase;
            color: rgba(255,255,255,.34);
          }

          .desktop-command-title,
          .desktop-command-value {
            margin-top: .45rem;
            font-family: var(--font-exo-2), sans-serif;
            font-size: 1.1rem;
            line-height: 1.15;
            font-weight: 900;
            color: rgba(255,255,255,.94);
          }

          .desktop-command-title { font-size: 1.35rem; }
          .desktop-command-meta { margin-top: .42rem; font-size: .76rem; color: rgba(255,255,255,.34); }

          .desktop-live-wave {
            display: flex;
            align-items: center;
            gap: 4px;
            width: 122px;
            height: 48px;
          }

          .desktop-live-wave span {
            flex: 1;
            min-width: 4px;
            transform-origin: bottom;
            border-radius: 999px;
            background: linear-gradient(to top, #7c3aed, #ec4899, #fb923c);
            box-shadow: 0 0 14px rgba(236,72,153,.24);
            animation: desktopLiveWave 1.15s ease-in-out infinite;
          }

          .now-playing-panel {
            border-color: rgba(251,146,60,.22);
            box-shadow: 0 32px 100px rgba(0,0,0,.34), 0 0 80px rgba(124,58,237,.08), inset 0 1px 0 rgba(255,255,255,.08);
          }
        }

        @media (min-width: 1280px) {
          .desktop-party-grid { align-items: start; }
          .desktop-main-column > section { border-radius: 32px; }
          .desktop-side-column > section { border-radius: 28px; }
          .now-playing-panel { padding: 1.65rem; }
        }

        @media (prefers-reduced-motion: reduce) {
          .party-action, .party-action__shine, .party-action__icon, .suggestion-orb, .vote-button--burst, .vote-button--burst .vote-button__plus {
            animation: none !important;
          }
        }

        @keyframes premiumCardSweep {
          0%, 70% { transform: translateX(-150%) skewX(-18deg); opacity: 0; }
          78% { opacity: .45; }
          100% { transform: translateX(260%) skewX(-18deg); opacity: 0; }
        }

        @keyframes premiumBorderPulse {
          0%, 100% { opacity: .45; filter: brightness(1); }
          50% { opacity: .9; filter: brightness(1.35); }
        }

        .premium-glass-card {
          position: relative;
          isolation: isolate;
          overflow: hidden;
          background:
            linear-gradient(180deg, rgba(255,255,255,.075), rgba(255,255,255,.025)),
            rgba(9,7,17,.58) !important;
          border-color: rgba(255,255,255,.12) !important;
          box-shadow:
            0 26px 80px rgba(0,0,0,.34),
            inset 0 1px 0 rgba(255,255,255,.1),
            0 0 0 1px rgba(168,85,247,.03);
          backdrop-filter: blur(26px) saturate(1.18);
          transition:
            transform .28s ease,
            border-color .28s ease,
            box-shadow .28s ease,
            background .28s ease;
        }

        .premium-glass-card::before {
          content: "";
          position: absolute;
          inset: 0;
          z-index: -1;
          border-radius: inherit;
          padding: 1px;
          background: linear-gradient(
            120deg,
            rgba(124,58,237,.45),
            rgba(236,72,153,.32) 46%,
            rgba(249,115,22,.38)
          );
          -webkit-mask:
            linear-gradient(#000 0 0) content-box,
            linear-gradient(#000 0 0);
          -webkit-mask-composite: xor;
          mask-composite: exclude;
          opacity: .5;
          animation: premiumBorderPulse 6s ease-in-out infinite;
          pointer-events: none;
        }

        .premium-glass-card::after {
          content: "";
          position: absolute;
          top: -35%;
          bottom: -35%;
          left: -28%;
          width: 18%;
          z-index: 2;
          background: linear-gradient(
            90deg,
            transparent,
            rgba(255,255,255,.18),
            transparent
          );
          filter: blur(6px);
          animation: premiumCardSweep 8s ease-in-out infinite;
          pointer-events: none;
        }

        .premium-glass-card:hover {
          transform: translateY(-3px);
          border-color: rgba(255,255,255,.18) !important;
          box-shadow:
            0 34px 96px rgba(0,0,0,.42),
            0 0 34px rgba(168,85,247,.12),
            inset 0 1px 0 rgba(255,255,255,.14);
        }

        .desktop-topbar img {
          filter:
            drop-shadow(0 0 16px rgba(168,85,247,.28))
            drop-shadow(0 0 22px rgba(236,72,153,.16));
        }

        .desktop-topbar .group:hover img {
          filter:
            drop-shadow(0 0 20px rgba(168,85,247,.42))
            drop-shadow(0 0 28px rgba(249,115,22,.2));
        }

        @media (max-width: 767px) {
          .v53-player-shell {
            display: none !important;
          }

          .mixparty-youtube-host--clip-visible,
          .mixparty-youtube-host--clip-visible iframe {
            width: 100% !important;
            height: 100% !important;
            min-height: 0 !important;
            max-height: 100% !important;
          }
        }

        @media (max-width: 767px) {
          .premium-glass-card:hover {
            transform: none;
          }
        }

        @media (prefers-reduced-motion: reduce) {
          .premium-glass-card::before,
          .premium-glass-card::after {
            animation: none !important;
          }
        }

        .v6-intelligence-suite { position: relative; isolation: isolate; }
        .v6-intelligence-suite::before { content:""; position:absolute; inset:-30% 45% auto -15%; height:260px; border-radius:999px; background:radial-gradient(circle,rgba(34,211,238,.13),transparent 68%); filter:blur(20px); pointer-events:none; z-index:-1; }
        .v6-suite-header { display:flex; align-items:flex-start; justify-content:space-between; gap:1rem; }
        .v6-confidence { min-width:92px; border:1px solid rgba(103,232,249,.17); border-radius:20px; background:rgba(6,20,35,.52); padding:.8rem 1rem; text-align:center; box-shadow:inset 0 1px 0 rgba(255,255,255,.06); }
        .v6-confidence span { display:block; font-size:1.5rem; line-height:1; font-weight:950; color:#a5f3fc; }
        .v6-confidence small { display:block; margin-top:.35rem; font-size:.62rem; font-weight:800; text-transform:uppercase; letter-spacing:.12em; color:rgba(255,255,255,.34); }
        .v6-metrics-grid { display:grid; grid-template-columns:repeat(4,minmax(0,1fr)); gap:.75rem; margin-top:1.25rem; }
        .v6-metric-card { min-height:154px; border:1px solid rgba(255,255,255,.08); border-radius:22px; background:linear-gradient(145deg,rgba(255,255,255,.055),rgba(0,0,0,.2)); padding:1rem; box-shadow:inset 0 1px 0 rgba(255,255,255,.06),0 16px 38px rgba(0,0,0,.15); transition:transform .25s ease,border-color .25s ease; }
        .v6-metric-card:hover { transform:translateY(-3px); border-color:rgba(103,232,249,.2); }
        .v6-metric-card p { margin-top:.85rem; font-size:.68rem; font-weight:900; text-transform:uppercase; letter-spacing:.13em; color:rgba(255,255,255,.34); }
        .v6-metric-card strong { display:block; margin-top:.35rem; font-size:1.05rem; color:#fff; }
        .v6-metric-card > span { display:block; margin-top:.65rem; font-size:.72rem; line-height:1.35; color:rgba(255,255,255,.4); }
        .v6-metric-card b { font-size:1.2rem; color:#cffafe; }
        .v6-metric-icon { display:flex; height:34px; width:34px; align-items:center; justify-content:center; border-radius:12px; border:1px solid rgba(255,255,255,.09); background:rgba(255,255,255,.055); color:#a5f3fc; }
        .v6-mixmate-grid { display:grid; grid-template-columns:minmax(0,1.5fr) minmax(280px,.7fr); gap:.75rem; margin-top:.75rem; }
        .v6-mixmate-card,.v6-session-card { border:1px solid rgba(255,255,255,.09); border-radius:24px; background:rgba(4,7,18,.46); padding:1rem; box-shadow:inset 0 1px 0 rgba(255,255,255,.05); }
        .v6-mixmate-card { display:flex; gap:1rem; align-items:flex-start; }
        .v6-mixmate-avatar { position:relative; flex:0 0 auto; height:54px; width:54px; border-radius:18px; padding:7px; background:linear-gradient(135deg,rgba(34,211,238,.22),rgba(168,85,247,.2),rgba(236,72,153,.18)); box-shadow:0 0 30px rgba(34,211,238,.12); }
        .v6-mixmate-avatar img { height:100%; width:100%; object-fit:contain; }
        .v6-mixmate-avatar span { position:absolute; right:-2px; bottom:-2px; height:13px; width:13px; border:3px solid #090912; border-radius:50%; background:#34d399; box-shadow:0 0 12px rgba(52,211,153,.85); }
        .v6-ai-badge { border:1px solid rgba(168,85,247,.25); border-radius:999px; background:rgba(168,85,247,.1); padding:.25rem .55rem; font-size:.58rem; font-weight:900; text-transform:uppercase; letter-spacing:.12em; color:#d8b4fe; }
        .v6-advice-chip { display:inline-flex; align-items:center; gap:.35rem; border:1px solid rgba(255,255,255,.08); border-radius:999px; background:rgba(255,255,255,.045); padding:.45rem .65rem; font-size:.68rem; font-weight:800; color:rgba(255,255,255,.54); }
        .v6-session-card > p { margin-top:.9rem; font-size:.78rem; line-height:1.55; color:rgba(255,255,255,.44); }
        .v6-session-stats { display:grid; grid-template-columns:repeat(3,1fr); gap:.45rem; margin-top:.85rem; }
        .v6-session-stats div { border:1px solid rgba(255,255,255,.06); border-radius:14px; background:rgba(255,255,255,.035); padding:.65rem .45rem; text-align:center; }
        .v6-session-stats strong { display:block; font-size:.95rem; }
        .v6-session-stats span { display:block; margin-top:.2rem; font-size:.58rem; color:rgba(255,255,255,.32); }
        .v6-recommendations-head { display:flex; align-items:center; justify-content:space-between; gap:1rem; margin-top:1.4rem; padding-top:1.15rem; border-top:1px solid rgba(255,255,255,.07); }
        .v6-suggestion-card { box-shadow:0 16px 38px rgba(0,0,0,.14); }
        @media(max-width:1100px){ .v6-metrics-grid{grid-template-columns:repeat(2,minmax(0,1fr));}.v6-mixmate-grid{grid-template-columns:1fr;} }

      `}
</style>

    </main>
  );
}
