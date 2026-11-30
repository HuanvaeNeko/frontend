'use client'

import { useState, useRef, useEffect, useCallback, Fragment, type ReactNode } from 'react'
import { useRouter, useSearchParams, useParams } from '@/lib/navigation'
import { motion, AnimatePresence } from 'motion/react'
import { useInterval, useEventListener, useDebounceFn } from 'ahooks'
import {
  ArrowLeft,
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Users,
  Monitor,
  Clock,
  Copy,
  Check,
  Settings,
  X,
  AlertTriangle,
  ShieldAlert,
} from 'lucide-react'
import { Avatar, Button, Dot, Glyph, IconButton, LiquidGlass, Row, Section, SectionHeader, SegmentedControl, Sheet, Text } from '../design'
import { webrtcApi, type ICEServer, type WSMessage, type Participant } from '@/features/webrtc/api/webrtc'
import { useAuthStore } from '@/features/auth/store/authStore'
import { useI18n } from '@/i18n/I18nProvider'
import { GuestJoinLobby } from './GuestJoinLobby'
import { toAbsoluteApiUrl, toApiRelativePath } from '@/lib/apiConfig'
import { ROUTES } from '@/lib/routes'
import { MOBILE_INTERACTIONS } from '@/lib/mobileInteractions'
import './meeting.css'

// =============================================
// 类型定义
// =============================================

interface RemoteStream {
  peerId: string
  stream: MediaStream
  participant: Participant
  isSpeaking: boolean
  cameraStream?: MediaStream
  screenStream?: MediaStream
}

interface TransceiverRefs {
  mic: RTCRtpTransceiver | null
  camera: RTCRtpTransceiver | null
  screen: RTCRtpTransceiver | null
}

type ScreenShareResolution = '1080p' | '2k' | '4k'
type ScreenShareFrameRate = 60 | 120

interface ScreenShareSettings {
  resolution: ScreenShareResolution
  frameRate: ScreenShareFrameRate
}

interface MediaError {
  type: 'camera' | 'microphone'
  reason: 'denied' | 'not_found' | 'in_use' | 'unknown'
  message: string
}

const RESOLUTION_MAP: Record<ScreenShareResolution, { width: number; height: number }> = {
  '1080p': { width: 1920, height: 1080 },
  '2k': { width: 2560, height: 1440 },
  '4k': { width: 3840, height: 2160 },
}

function getAvailableResolutions(): ScreenShareResolution[] {
  // Check if running in browser environment
  if (typeof window === 'undefined') return ['1080p']
  
  const screenWidth = window.screen.width * (window.devicePixelRatio || 1)
  const screenHeight = window.screen.height * (window.devicePixelRatio || 1)
  const all: ScreenShareResolution[] = ['1080p', '2k', '4k']
  return all.filter((res) => {
    const { width, height } = RESOLUTION_MAP[res]
    return width <= screenWidth && height <= screenHeight
  })
}

type Translate = ReturnType<typeof useI18n>['t']

function parseMediaError(err: unknown, type: 'camera' | 'microphone', t: Translate): MediaError {
  const device = type === 'camera' ? t('meeting.media.camera') : t('meeting.media.microphone')
  if (err instanceof Error) {
    switch (err.name) {
      case 'NotAllowedError':
      case 'PermissionDeniedError':
        return { type, reason: 'denied', message: t('meeting.media.denied', { device }) }
      case 'NotFoundError':
        return { type, reason: 'not_found', message: t('meeting.media.notFound', { device }) }
      case 'NotReadableError':
        return { type, reason: 'in_use', message: t('meeting.media.inUse', { device }) }
      default:
        return { type, reason: 'unknown', message: t('meeting.media.failedWithDetail', { device, detail: err.message }) }
    }
  }
  return { type, reason: 'unknown', message: t('meeting.media.failed', { device }) }
}

/** 文案里的 `{name}` 占位换成 React 节点（`t` 不传参数时占位原样保留） */
function withNodes(template: string, nodes: Record<string, ReactNode>): ReactNode[] {
  return template.split(/\{(\w+)\}/).map((part, i) => (i % 2 === 1 ? <Fragment key={part}>{nodes[part] ?? `{${part}}`}</Fragment> : part))
}

// =============================================
// 组件
// =============================================

export default function VideoMeeting() {
  const { t } = useI18n()
  const router = useRouter()
  const searchParams = useSearchParams()
  const params = useParams<{ roomId?: string }>()
  const urlRoomId = params?.roomId
  const { user } = useAuthStore()
  
  const roomId = urlRoomId || searchParams.get('room') || ''
  const password = searchParams.get('pwd') || ''
  const nameParam = searchParams.get('name')
  const urlToken = searchParams.get('token') || ''
  // 没登录、链接里也没带 name 的访客：先在 GuestJoinLobby 填一个显示名称再入会
  const [guestName, setGuestName] = useState<string | null>(null)
  const needsGuestName = !nameParam && !user && !urlToken && guestName === null
  const displayName = nameParam || user?.nickname || guestName || t('meeting.guest')
  
  // UI 状态
  const [isConnected, setIsConnected] = useState(false)
  const [isConnecting, setIsConnecting] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [isMuted, setIsMuted] = useState(false)
  const [isVideoEnabled, setIsVideoEnabled] = useState(true)
  const [isScreenSharing, setIsScreenSharing] = useState(false)
  // const [isFullscreen, setIsFullscreen] = useState(false) // Replaced by ahooks
  const [showControls, setShowControls] = useState(true)
  const [copied, setCopied] = useState(false)
  const [participants, setParticipants] = useState<Participant[]>([])
  const [remoteStreams, setRemoteStreams] = useState<RemoteStream[]>([])
  const [meetingDuration, setMeetingDuration] = useState(0)
  const [activeVideoId, setActiveVideoId] = useState<string | null>(null)
  const [isSpeaking, setIsSpeaking] = useState(false)
  const [showParticipants, setShowParticipants] = useState(false)
  const [showScreenShareSettings, setShowScreenShareSettings] = useState(false)
  const [screenShareSettings, setScreenShareSettings] = useState<ScreenShareSettings>({ resolution: '1080p', frameRate: 60 })
  const [availableResolutions, setAvailableResolutions] = useState<ScreenShareResolution[]>(['1080p'])
  const [mediaError, setMediaError] = useState<MediaError | null>(null)
  const [showPermissionGuide, setShowPermissionGuide] = useState(false)
  const [isTouchLandscape, setIsTouchLandscape] = useState(false)
  const [isCompactViewport, setIsCompactViewport] = useState(false)
  const [isTouchDevice, setIsTouchDevice] = useState(false)
  const [isMobileViewport, setIsMobileViewport] = useState(false)

  // Ahooks
  const copyText = (text: string) => {
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      navigator.clipboard.writeText(text).catch(console.error)
    }
  }
  
  // Refs
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const wsRef = useRef<WebSocket | null>(null)
  const peerConnectionsRef = useRef<Record<string, RTCPeerConnection>>({})
  const transceiverMapRef = useRef<Map<string, TransceiverRefs>>(new Map())
  const dataChannelsRef = useRef<Map<string, RTCDataChannel>>(new Map())
  const mediaTypeMapsRef = useRef<Map<string, Map<string, 'camera' | 'screen'>>>(new Map())
  const iceServersRef = useRef<ICEServer[]>([])
  const myIdRef = useRef<string>('')
  // const controlsTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null) // Replaced by ahooks
  const negotiationLockRef = useRef<Set<string>>(new Set())
  const participantsRef = useRef<Participant[]>([])
  
  // 发言检测
  const audioContextRef = useRef<AudioContext | null>(null)
  const analyserRef = useRef<AnalyserNode | null>(null)
  const animationFrameRef = useRef<number>(0)
  const lastSpeakingRef = useRef(false)
  const isCreatorRef = useRef(false)
  const isMutedRef = useRef(isMuted)
  const isVideoEnabledRef = useRef(isVideoEnabled)
  const isScreenSharingRef = useRef(isScreenSharing)
  useEffect(() => { isMutedRef.current = isMuted }, [isMuted])
  useEffect(() => { isVideoEnabledRef.current = isVideoEnabled }, [isVideoEnabled])
  useEffect(() => { isScreenSharingRef.current = isScreenSharing }, [isScreenSharing])

  // =============================================
  // 生命周期
  // =============================================

  useEffect(() => {
    // 没有房间号的报错文案在渲染时按当前语言取（见下方 shownError），这里只停掉「连接中」
    if (!roomId) {
      setIsConnecting(false)
      return
    }
    if (needsGuestName) return
    setAvailableResolutions(getAvailableResolutions())
    initMeeting()
    return () => cleanup()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [roomId, needsGuestName])

  // Controls Visibility Logic (ahooks)
  const { run: hideControls } = useDebounceFn(
    () => setShowControls(false),
    { wait: 3000 }
  )

  const resetTimer = useCallback(() => {
    setShowControls(true)
    hideControls()
  }, [hideControls])

  useEventListener('mousemove', () => {
    if (!isTouchDevice) resetTimer()
  })

  useEffect(() => {
    if (isTouchDevice) {
      setShowControls(true)
    } else {
      resetTimer()
    }
  }, [isTouchDevice, resetTimer])

  // Meeting Duration Timer (ahooks)
  useInterval(() => {
    setMeetingDuration(prev => prev + 1)
  }, isConnected ? 1000 : undefined)

  // Viewport Updates (ahooks event listener)
  const updateViewportMode = useCallback(() => {
    const width = window.innerWidth
    const height = window.innerHeight
    const coarsePointer = window.matchMedia('(pointer: coarse)').matches
    const isLandscape = width > height
    const mobileViewport = width < 768
    const touchLandscape = coarsePointer && isLandscape && height < 760

    setIsTouchDevice(coarsePointer)
    setIsMobileViewport(mobileViewport)
    setIsTouchLandscape(touchLandscape)
    setIsCompactViewport(height < 560)

    if (!mobileViewport && !touchLandscape) {
      setShowParticipants(false)
    }
  }, [])

  useEventListener('resize', updateViewportMode)
  useEventListener('orientationchange', updateViewportMode)

  useEffect(() => {
    updateViewportMode()
  }, [updateViewportMode])

  useEffect(() => {
    participantsRef.current = participants
  }, [participants])

  // 权限错误时显示引导
  useEffect(() => {
    if (mediaError?.reason === 'denied') {
      setShowPermissionGuide(true)
    }
  }, [mediaError])

  // 同步本地 <video> 的 srcObject：摄像头流或投屏流
  useEffect(() => {
    if (!localVideoRef.current) return
    const stream = isScreenSharing ? screenStreamRef.current : localStreamRef.current
    if (stream) localVideoRef.current.srcObject = stream
  }, [isScreenSharing, isConnected])

  // =============================================
  // 发言检测
  // =============================================

  const broadcastSpeakingStatus = useCallback((speaking: boolean) => {
    const message = JSON.stringify({ type: 'speaking', speaking })
    dataChannelsRef.current.forEach((channel) => {
      if (channel.readyState === 'open') {
        channel.send(message)
      }
    })
  }, [])

  const startVolumeDetection = useCallback((stream: MediaStream) => {
    try {
      const audioContext = new AudioContext()
      const analyser = audioContext.createAnalyser()
      analyser.fftSize = 256
      analyser.smoothingTimeConstant = 0.5

      const source = audioContext.createMediaStreamSource(stream)
      source.connect(analyser)

      audioContextRef.current = audioContext
      analyserRef.current = analyser

      const dataArray = new Uint8Array(analyser.frequencyBinCount)
      const SPEAKING_THRESHOLD = 30

      const detectVolume = () => {
        analyser.getByteFrequencyData(dataArray)
        let sum = 0
        for (let i = 0; i < dataArray.length; i++) sum += dataArray[i]
        const average = sum / dataArray.length
        const speaking = average > SPEAKING_THRESHOLD

        if (speaking !== lastSpeakingRef.current) {
          lastSpeakingRef.current = speaking
          setIsSpeaking(speaking)
          broadcastSpeakingStatus(speaking)
        }

        animationFrameRef.current = requestAnimationFrame(detectVolume)
      }

      detectVolume()
    } catch (err) {
      console.warn('发言检测初始化失败:', err)
    }
  }, [broadcastSpeakingStatus])

  const stopVolumeDetection = useCallback(() => {
    if (animationFrameRef.current) cancelAnimationFrame(animationFrameRef.current)
    if (audioContextRef.current) {
      audioContextRef.current.close().catch(() => {})
      audioContextRef.current = null
    }
    analyserRef.current = null
    lastSpeakingRef.current = false
    setIsSpeaking(false)
  }, [])

  // =============================================
  // DataChannel 媒体类型广播
  // =============================================

  const broadcastMediaType = useCallback((peerId: string, mid: string, mediaType: 'camera' | 'screen') => {
    const channel = dataChannelsRef.current.get(peerId)
    if (channel?.readyState === 'open') {
      channel.send(JSON.stringify({ type: 'media-type', mid, mediaType }))
    }
  }, [])

  const waitForMidAndBroadcast = useCallback((transceiver: RTCRtpTransceiver, peerId: string, mediaType: 'camera' | 'screen') => {
    let attempts = 0
    const checkMid = () => {
      if (transceiver.mid) {
        broadcastMediaType(peerId, transceiver.mid, mediaType)
      } else if (attempts < 20) {
        attempts++
        setTimeout(checkMid, 100)
      }
    }
    checkMid()
  }, [broadcastMediaType])

  const updateRemoteStreamsFromMediaType = useCallback((peerId: string) => {
    const pc = peerConnectionsRef.current[peerId]
    const peerMap = mediaTypeMapsRef.current.get(peerId)
    if (!pc || !peerMap) return
    let cameraStream: MediaStream | undefined
    let screenStream: MediaStream | undefined
    pc.getTransceivers().forEach(transceiver => {
      const mid = transceiver.mid
      if (!mid) return
      const type = peerMap.get(mid)
      const track = transceiver.receiver.track
      if (!track || track.kind !== 'video') return
      if (type === 'camera') cameraStream = new MediaStream([track])
      else if (type === 'screen') screenStream = new MediaStream([track])
    })
    setRemoteStreams(prev => prev.map(s =>
      s.peerId === peerId ? { ...s, cameraStream, screenStream } : s
    ))
  }, [])

  const handleDataChannelMessage = useCallback((peerId: string, data: string) => {
    try {
      const message = JSON.parse(data)
      if (message.type === 'speaking') {
        setRemoteStreams(prev => prev.map(s =>
          s.peerId === peerId ? { ...s, isSpeaking: message.speaking } : s
        ))
      } else if (message.type === 'media-type') {
        if (!mediaTypeMapsRef.current.has(peerId)) {
          mediaTypeMapsRef.current.set(peerId, new Map())
        }
        mediaTypeMapsRef.current.get(peerId)!.set(message.mid, message.mediaType)
        updateRemoteStreamsFromMediaType(peerId)
      }
    } catch {
      // 忽略解析错误
    }
  }, [updateRemoteStreamsFromMediaType])

  // =============================================
  // 初始化
  // =============================================

  const initMeeting = async () => {
    try {
      setIsConnecting(true)
      setError(null)
      await getLocalStream()
      
      let wsToken: string
      
      if (urlToken) {
        wsToken = urlToken
        try {
          const iceServers = await webrtcApi.getIceServers()
          iceServersRef.current = iceServers
        } catch {
          iceServersRef.current = [{ urls: ['stun:stun.l.google.com:19302'] }]
        }
      } else {
        const joinResult = await webrtcApi.joinRoom(roomId, {
          password,
          display_name: displayName,
          // 请求体这个字段要的是**相对路径**，不是 store 里那个绝对地址：
          // `backend-docs/webrtc/WebRTC房间.md:154` 逐字写着
          // `"avatar_url": "avatars/guest.png?t=1706000000"  // 可选，头像相对路径`。
          // 后端把它原样转给房间里每一个人（:181 / :265 / :302），所以发绝对地址
          // 坏的是**别人**屏幕上的图——而本项目会故意把基址指到本地反代，
          // 那时发出去的会是 `http://127.0.0.1:8787/...`，别人根本连不上。
          avatar_url: toApiRelativePath(user?.avatar_url),
        })
        wsToken = joinResult.ws_token
        iceServersRef.current = joinResult.ice_servers
      }
      
      connectSignaling(wsToken)
    } catch (err) {
      console.error('初始化会议失败:', err)
      setError(err instanceof Error ? err.message : t('meeting.errors.joinFailed'))
      setIsConnecting(false)
    }
  }

  const getLocalStream = async () => {
    try {
      if (!navigator.mediaDevices?.enumerateDevices) {
        console.warn('navigator.mediaDevices 不可用，可能不在安全上下文中（需要 HTTPS 或 localhost）')
        setMediaError({ type: 'camera', reason: 'unknown', message: t('meeting.media.insecureContext') })
        setIsVideoEnabled(false)
        setIsMuted(true)
        return
      }
      const devices = await navigator.mediaDevices.enumerateDevices()
      const hasVideo = devices.some(d => d.kind === 'videoinput')
      const hasAudio = devices.some(d => d.kind === 'audioinput')
      if (!hasVideo && !hasAudio) {
        setMediaError({ type: 'camera', reason: 'not_found', message: t('meeting.media.noDevices') })
        setIsVideoEnabled(false)
        setIsMuted(true)
        return
      }
      const constraints: MediaStreamConstraints = {}
      if (hasVideo) constraints.video = true
      if (hasAudio) constraints.audio = true
      const stream = await navigator.mediaDevices.getUserMedia(constraints)
      localStreamRef.current = stream
      if (localVideoRef.current) localVideoRef.current.srcObject = stream
      setIsVideoEnabled(hasVideo)
      setIsMuted(!hasAudio)
      if (hasAudio) startVolumeDetection(stream)
    } catch (err) {
      const mediaErr = parseMediaError(err, 'camera', t)
      console.warn('获取媒体流失败:', mediaErr.message)
      setMediaError(mediaErr)
      setIsVideoEnabled(false)
      setIsMuted(true)
    }
  }

  // =============================================
  // 信令连接
  // =============================================

  const connectSignaling = (token: string) => {
    const ws = webrtcApi.createSignalingConnection(roomId, token)
    wsRef.current = ws
    ws.onopen = () => { setIsConnected(true); setIsConnecting(false) }
    ws.onmessage = (event) => handleSignalingMessage(JSON.parse(event.data))
    ws.onclose = () => setIsConnected(false)
    ws.onerror = () => { setError(t('meeting.errors.signalingFailed')); setIsConnecting(false) }
  }

  const handleSignalingMessage = async (message: WSMessage) => {
    switch (message.type) {
      case 'joined':
        myIdRef.current = message.participant_id
        setParticipants(message.participants)
        // 检测是否是创建者
        isCreatorRef.current = message.participants.length === 0
        for (const p of message.participants) {
          if (shouldInitiateOffer(myIdRef.current, p.id)) await createOffer(p.id)
        }
        break
      case 'peer_joined':
        setParticipants(prev => [...prev, message.participant])
        if (shouldInitiateOffer(myIdRef.current, message.participant.id)) await createOffer(message.participant.id)
        break
      case 'peer_left':
        setParticipants(prev => prev.filter(p => p.id !== message.participant_id))
        closePeerConnection(message.participant_id)
        break
      case 'offer': await handleOffer(message.from, message.sdp); break
      case 'answer': await handleAnswer(message.from, message.sdp); break
      case 'candidate': await handleCandidate(message.from, message.candidate); break
      case 'room_closed': setError(t('meeting.errors.roomClosed', { reason: message.reason })); cleanup(); break
      case 'error': console.error('服务器错误:', message.code, message.message); break
    }
  }

  const shouldInitiateOffer = (myId: string, peerId: string): boolean => myId < peerId

  // =============================================
  // PeerConnection 管理 (Transceiver 架构)
  // =============================================

  const getTransceiverRefs = useCallback((peerId: string): TransceiverRefs => {
    let refs = transceiverMapRef.current.get(peerId)
    if (!refs) {
      refs = { mic: null, camera: null, screen: null }
      transceiverMapRef.current.set(peerId, refs)
    }
    return refs
  }, [])

  const addTransceiversForCurrentState = useCallback(async (peerId: string, pc: RTCPeerConnection) => {
    const refs = getTransceiverRefs(peerId)
    const local = localStreamRef.current
    const screen = screenStreamRef.current
    const muted = isMutedRef.current
    const videoOn = isVideoEnabledRef.current
    const screenOn = isScreenSharingRef.current

    if (local) {
      const audioTrack = local.getAudioTracks()[0]
      if (audioTrack && !muted) {
        if (!refs.mic) {
          refs.mic = pc.addTransceiver(audioTrack, { direction: 'sendrecv' })
        } else {
          await refs.mic.sender.replaceTrack(audioTrack)
          if (refs.mic.direction !== 'sendrecv') refs.mic.direction = 'sendrecv'
        }
      }
      const videoTrack = local.getVideoTracks()[0]
      if (videoTrack && videoOn && !screenOn) {
        if (!refs.camera) {
          refs.camera = pc.addTransceiver(videoTrack, { direction: 'sendrecv' })
          waitForMidAndBroadcast(refs.camera, peerId, 'camera')
        } else {
          await refs.camera.sender.replaceTrack(videoTrack)
          if (refs.camera.direction !== 'sendrecv') refs.camera.direction = 'sendrecv'
          if (refs.camera.mid) broadcastMediaType(peerId, refs.camera.mid, 'camera')
        }
      }
    }
    if (screen) {
      const screenTrack = screen.getVideoTracks()[0]
      if (screenTrack) {
        if (!refs.screen) {
          refs.screen = pc.addTransceiver(screenTrack, { direction: 'sendrecv' })
          waitForMidAndBroadcast(refs.screen, peerId, 'screen')
        } else {
          await refs.screen.sender.replaceTrack(screenTrack)
          if (refs.screen.direction !== 'sendrecv') refs.screen.direction = 'sendrecv'
          if (refs.screen.mid) broadcastMediaType(peerId, refs.screen.mid, 'screen')
        }
      }
    }
  }, [getTransceiverRefs, waitForMidAndBroadcast, broadcastMediaType])

  const stopMicTransceiver = useCallback((peerId: string) => {
    const refs = transceiverMapRef.current.get(peerId)
    if (refs?.mic) {
      refs.mic.sender.replaceTrack(null).catch(() => {})
      refs.mic.direction = 'inactive'
    }
  }, [])

  const stopCameraTransceiver = useCallback((peerId: string) => {
    const refs = transceiverMapRef.current.get(peerId)
    if (refs?.camera) {
      refs.camera.sender.replaceTrack(null).catch(() => {})
      refs.camera.direction = 'inactive'
    }
  }, [])

  const stopScreenTransceiver = useCallback((peerId: string) => {
    const refs = transceiverMapRef.current.get(peerId)
    if (refs?.screen) {
      refs.screen.sender.replaceTrack(null).catch(() => {})
      refs.screen.direction = 'inactive'
    }
  }, [])

  const addMicTransceiverForAll = useCallback(async (track: MediaStreamTrack) => {
    for (const [peerId, pc] of Object.entries(peerConnectionsRef.current)) {
      getTransceiverRefs(peerId)
      const tRefs = transceiverMapRef.current.get(peerId)!
      if (!tRefs.mic) {
        tRefs.mic = pc.addTransceiver(track, { direction: 'sendrecv' })
      } else {
        await tRefs.mic.sender.replaceTrack(track)
        tRefs.mic.direction = 'sendrecv'
      }
    }
  }, [getTransceiverRefs])

  const addCameraTransceiverForAll = useCallback(async (track: MediaStreamTrack) => {
    for (const [peerId, pc] of Object.entries(peerConnectionsRef.current)) {
      const tRefs = getTransceiverRefs(peerId)
      if (!tRefs.camera) {
        tRefs.camera = pc.addTransceiver(track, { direction: 'sendrecv' })
        waitForMidAndBroadcast(tRefs.camera, peerId, 'camera')
      } else {
        await tRefs.camera.sender.replaceTrack(track)
        tRefs.camera.direction = 'sendrecv'
        if (tRefs.camera.mid) broadcastMediaType(peerId, tRefs.camera.mid, 'camera')
      }
    }
  }, [getTransceiverRefs, waitForMidAndBroadcast, broadcastMediaType])

  const addScreenTransceiverForAll = useCallback(async (track: MediaStreamTrack) => {
    for (const [peerId, pc] of Object.entries(peerConnectionsRef.current)) {
      const tRefs = getTransceiverRefs(peerId)
      if (!tRefs.screen) {
        tRefs.screen = pc.addTransceiver(track, { direction: 'sendrecv' })
        waitForMidAndBroadcast(tRefs.screen, peerId, 'screen')
      } else {
        await tRefs.screen.sender.replaceTrack(track)
        tRefs.screen.direction = 'sendrecv'
        if (tRefs.screen.mid) broadcastMediaType(peerId, tRefs.screen.mid, 'screen')
      }
    }
  }, [getTransceiverRefs, waitForMidAndBroadcast, broadcastMediaType])

  const createPeerConnection = (peerId: string): RTCPeerConnection => {
    const config: RTCConfiguration = {
      iceServers: iceServersRef.current.map(server => ({
        urls: server.urls, username: server.username, credential: server.credential,
      })),
    }
    const pc = new RTCPeerConnection(config)

    getTransceiverRefs(peerId)

    // 不在此处添加 transceiver，由 createOffer / handleOffer 按当前媒体状态添加
    // 设置 DataChannel
    const channel = pc.createDataChannel('status', { ordered: true })
    channel.onmessage = (e) => handleDataChannelMessage(peerId, e.data)
    channel.onopen = () => {
      const refs = transceiverMapRef.current.get(peerId)
      if (refs?.camera?.mid) broadcastMediaType(peerId, refs.camera.mid, 'camera')
      if (refs?.screen?.mid) broadcastMediaType(peerId, refs.screen.mid, 'screen')
    }
    dataChannelsRef.current.set(peerId, channel)

    pc.ondatachannel = (event) => {
      event.channel.onmessage = (e) => handleDataChannelMessage(peerId, e.data)
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && wsRef.current) webrtcApi.sendCandidate(wsRef.current, peerId, event.candidate.toJSON())
    }

    pc.ontrack = (event) => {
      const participant = participantsRef.current.find(p => p.id === peerId)
      if (participant && event.streams[0]) {
        setRemoteStreams(prev => {
          const existing = prev.find(s => s.peerId === peerId)
          if (existing) return prev.map(s => s.peerId === peerId ? { ...s, stream: event.streams[0] } : s)
          return [...prev, { peerId, stream: event.streams[0], participant, isSpeaking: false }]
        })
      }
    }

    pc.onnegotiationneeded = async () => {
      // 安全重协商：检查 signalingState 和锁
      if (pc.signalingState !== 'stable' || negotiationLockRef.current.has(peerId)) return
      negotiationLockRef.current.add(peerId)
      try {
        const offer = await pc.createOffer()
        await pc.setLocalDescription(offer)
        if (wsRef.current && offer.sdp) webrtcApi.sendOffer(wsRef.current, peerId, offer.sdp)
      } catch (err) {
        console.error('重协商失败:', err)
      } finally {
        negotiationLockRef.current.delete(peerId)
      }
    }

    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') closePeerConnection(peerId)
    }

    peerConnectionsRef.current[peerId] = pc
    return pc
  }

  const createOffer = async (peerId: string) => {
    const pc = createPeerConnection(peerId)
    await addTransceiversForCurrentState(peerId, pc)
    const offer = await pc.createOffer()
    await pc.setLocalDescription(offer)
    if (wsRef.current && offer.sdp) webrtcApi.sendOffer(wsRef.current, peerId, offer.sdp)
  }

  const handleOffer = async (peerId: string, sdp: string) => {
    let pc = peerConnectionsRef.current[peerId]
    if (!pc) pc = createPeerConnection(peerId)
    await pc.setRemoteDescription({ type: 'offer', sdp })
    await addTransceiversForCurrentState(peerId, pc)
    const answer = await pc.createAnswer()
    await pc.setLocalDescription(answer)
    if (wsRef.current && answer.sdp) webrtcApi.sendAnswer(wsRef.current, peerId, answer.sdp)
  }

  const handleAnswer = async (peerId: string, sdp: string) => {
    const pc = peerConnectionsRef.current[peerId]
    if (pc) await pc.setRemoteDescription({ type: 'answer', sdp })
  }

  const handleCandidate = async (peerId: string, candidate: RTCIceCandidateInit) => {
    const pc = peerConnectionsRef.current[peerId]
    if (pc) await pc.addIceCandidate(new RTCIceCandidate(candidate))
  }

  const closePeerConnection = (peerId: string) => {
    const pc = peerConnectionsRef.current[peerId]
    if (pc) { pc.close(); delete peerConnectionsRef.current[peerId] }
    transceiverMapRef.current.delete(peerId)
    dataChannelsRef.current.delete(peerId)
    mediaTypeMapsRef.current.delete(peerId)
    setRemoteStreams(prev => prev.filter(s => s.peerId !== peerId))
  }

  const cleanup = () => {
    stopVolumeDetection()
    Object.keys(peerConnectionsRef.current).forEach(closePeerConnection)
    if (wsRef.current) { webrtcApi.leaveRoom(wsRef.current); wsRef.current.close(); wsRef.current = null }
    if (localStreamRef.current) { localStreamRef.current.getTracks().forEach(track => track.stop()); localStreamRef.current = null }
    if (screenStreamRef.current) { screenStreamRef.current.getTracks().forEach(track => track.stop()); screenStreamRef.current = null }
  }

  // =============================================
  // 媒体控制
  // =============================================

  const toggleMute = async () => {
    const nextMuted = !isMuted
    if (nextMuted) {
      Object.keys(peerConnectionsRef.current).forEach(stopMicTransceiver)
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach(t => { t.enabled = false })
        stopVolumeDetection()
        broadcastSpeakingStatus(false)
      }
    } else {
      if (localStreamRef.current) {
        const audioTrack = localStreamRef.current.getAudioTracks()[0]
        if (audioTrack) {
          audioTrack.enabled = true
          await addMicTransceiverForAll(audioTrack)
          startVolumeDetection(localStreamRef.current)
        }
      }
    }
    setIsMuted(nextMuted)
  }

  const toggleVideo = async () => {
    const nextEnabled = !isVideoEnabled
    if (!nextEnabled) {
      Object.keys(peerConnectionsRef.current).forEach(stopCameraTransceiver)
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach(t => { t.enabled = false })
      }
    } else {
      if (localStreamRef.current) {
        const videoTrack = localStreamRef.current.getVideoTracks()[0]
        if (videoTrack) {
          videoTrack.enabled = true
          await addCameraTransceiverForAll(videoTrack)
        }
      }
    }
    setIsVideoEnabled(nextEnabled)
  }

  const toggleScreenShare = async (settings?: ScreenShareSettings) => {
    if (isScreenSharing) {
      Object.keys(peerConnectionsRef.current).forEach(stopScreenTransceiver)
      if (screenStreamRef.current) {
        screenStreamRef.current.getTracks().forEach(t => t.stop())
        screenStreamRef.current = null
      }
      if (localStreamRef.current) {
        const videoTrack = localStreamRef.current.getVideoTracks()[0]
        if (videoTrack) await addCameraTransceiverForAll(videoTrack)
      }
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current
      }
      setIsScreenSharing(false)
    } else {
      try {
        if (!navigator.mediaDevices?.getDisplayMedia) {
          setMediaError({ type: 'camera', reason: 'unknown', message: t('meeting.media.screenShareInsecure') })
          setShowPermissionGuide(true)
          return
        }
        const res = settings?.resolution ?? screenShareSettings.resolution
        const fps = settings?.frameRate ?? screenShareSettings.frameRate
        const { width, height } = RESOLUTION_MAP[res]
        const screenStream = await navigator.mediaDevices.getDisplayMedia({
          video: {
            frameRate: { ideal: fps, max: fps },
            width: { ideal: width },
            height: { ideal: height },
          } as MediaTrackConstraints,
          audio: false,
        })
        screenStreamRef.current = screenStream
        const videoTrack = screenStream.getVideoTracks()[0]
        if ('contentHint' in videoTrack) {
          (videoTrack as MediaStreamTrack & { contentHint: string }).contentHint = 'motion'
        }
        await addScreenTransceiverForAll(videoTrack)
        if (localVideoRef.current) localVideoRef.current.srcObject = screenStream
        videoTrack.onended = () => toggleScreenShare()
        setIsScreenSharing(true)
      } catch (err) {
        console.error('屏幕共享失败:', err)
      }
    }
  }

  const leaveMeeting = () => { cleanup(); router.push(ROUTES.app.meeting) }

  const copyShareLink = () => {
    // 原来拼的是 /video-meeting（少了 /app），别人点开是 404；访客拿着这条链接可以免登录进会
    const query = new URLSearchParams({ room: roomId })
    if (password) query.set('pwd', password)
    copyText(`${window.location.origin}${ROUTES.app.videoMeeting}?${query.toString()}`)
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  const formatDuration = (seconds: number) => {
    const h = Math.floor(seconds / 3600), m = Math.floor((seconds % 3600) / 60), s = seconds % 60
    return `${h.toString().padStart(2, '0')}:${m.toString().padStart(2, '0')}:${s.toString().padStart(2, '0')}`
  }

  const localDisplayStream = isScreenSharing ? screenStreamRef.current : localStreamRef.current
  const allStreams = [
    { id: 'local', isLocal: true, stream: localDisplayStream ?? localStreamRef.current, name: displayName, isSpeaking, isCreator: isCreatorRef.current, audioStream: null as MediaStream | null },
    ...remoteStreams.map(rs => ({
      id: rs.peerId,
      isLocal: false,
      stream: rs.screenStream || rs.cameraStream || rs.stream,
      audioStream: rs.stream,
      name: rs.participant.name,
      isSpeaking: rs.isSpeaking,
      isCreator: rs.participant.is_creator,
    })),
  ]
  const gridLayoutClass = isTouchLandscape && allStreams.length >= 3
    ? 'grid-cols-3'
    : allStreams.length === 1
      ? 'grid-cols-1 max-w-xl mx-auto'
      : allStreams.length === 2
        ? 'grid-cols-2 max-w-3xl mx-auto'
        : allStreams.length <= 4
          ? 'grid-cols-2'
          : 'grid-cols-2 sm:grid-cols-3'


  // =============================================
  // 访客大厅（未登录且未填昵称）
  // =============================================

  if (roomId && needsGuestName) {
    return <GuestJoinLobby roomId={roomId} onJoin={setGuestName} />
  }

  // =============================================
  // 错误页面
  // =============================================

  const shownError = roomId ? error : t('meeting.errors.missingRoomId')
  if (shownError) {
    return (
      <div className="hig-vm fixed inset-0 z-50 flex flex-col overflow-hidden" data-testid="video-meeting">
        <div className="hig-vm-state" data-testid="vm-error">
          <span className="hig-vm-state-icon" data-tone="red">
            <Glyph icon={PhoneOff} size={24} />
          </span>
          <Text as="h1" variant="title1">{t('meeting.errorTitle')}</Text>
          <Text as="p" variant="callout" tone="secondary">{shownError}</Text>
          <Button variant="prominent" size="large" onClick={() => router.push(ROUTES.app.chat)}>
            <Glyph icon={ArrowLeft} size={17} />
            {t('meeting.backToChat')}
          </Button>
        </div>
      </div>
    )
  }

  // =============================================
  // 连接中
  // =============================================

  if (isConnecting) {
    return (
      <div className="hig-vm fixed inset-0 z-50 flex flex-col overflow-hidden" data-testid="video-meeting">
        <div className="hig-vm-state" role="status" aria-label={t('meeting.connecting')} data-testid="vm-connecting">
          <span className="hig-vm-spinner" aria-hidden="true" />
          <Text as="p" variant="body">{t('meeting.connecting')}</Text>
          {roomId && <Text as="p" variant="footnote" tone="secondary" className="hig-vm-mono">{roomId}</Text>}
        </div>
      </div>
    )
  }

  // =============================================
  // 主页面
  // =============================================

  // 纯图标按钮的可读名称（同 APP MeetingPage.tsx 控制栏的 title）
  const leaveLabel = t('meeting.controls.leave')
  const participantsLabel = t('meeting.participants', { n: participants.length + 1 })
  const closeParticipantsLabel = t('meeting.closeParticipants')
  const micLabel = isMuted ? t('meeting.controls.micOn') : t('meeting.controls.micOff')
  const cameraLabel = isVideoEnabled ? t('meeting.controls.cameraOff') : t('meeting.controls.cameraOn')
  const screenShareLabel = isScreenSharing ? t('meeting.controls.stopSharing') : t('meeting.controls.shareScreen')
  const screenShareSettingsLabel = t('meeting.screenShare.title')

  return (
    <div
      className="hig-vm fixed inset-0 z-50 flex flex-col overflow-hidden"
      data-testid="video-meeting"
      onClick={() => isTouchDevice && setShowControls(!showControls)}
    >
      {/* 顶栏：返回 / 房间号 · 时长 / 复制邀请 / 参与者 */}
      <AnimatePresence>
        {showControls && (
          <motion.header
            initial={{ y: -56, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: -56, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className={`mobile-top-safe hig-vm-header${isCompactViewport ? ' hig-vm-header-compact' : ''}`}
          >
            <LiquidGlass variant="clear" dim className="hig-vm-pill">
              <IconButton
                label={leaveLabel}
                title={leaveLabel}
                variant="glass"
                size="large"
                className="hig-vm-ctl"
                onClick={(e) => {
                  e.stopPropagation()
                  leaveMeeting()
                }}
              >
                <Glyph icon={ArrowLeft} size={20} />
              </IconButton>
              <span className="hig-vm-room">
                <Dot color="var(--sys-green)" className="hig-vm-live-dot" />
                <Text as="span" variant="callout" className="hig-vm-mono">{roomId}</Text>
              </span>
            </LiquidGlass>
            <LiquidGlass variant="clear" dim className="hig-vm-pill">
              <span className="hig-vm-room hig-vm-room-inline">
                <Glyph icon={Clock} size={17} />
                <Text as="span" variant="callout" className="hig-vm-mono">{formatDuration(meetingDuration)}</Text>
              </span>
              <IconButton
                label={t('chat.webrtc.copyInviteLink')}
                title={t('chat.webrtc.copyInviteLink')}
                variant="glass"
                size="large"
                className={`hig-vm-ctl${copied ? ' hig-vm-ctl-ok' : ''}`}
                data-testid="vm-copy-link"
                onClick={(e) => {
                  e.stopPropagation()
                  copyShareLink()
                }}
              >
                <Glyph icon={copied ? Check : Copy} size={20} />
              </IconButton>
              <IconButton
                label={participantsLabel}
                title={participantsLabel}
                variant="glass"
                size="large"
                className="hig-vm-ctl"
                onClick={(e) => {
                  e.stopPropagation()
                  setShowParticipants(!showParticipants)
                }}
              >
                <Glyph icon={Users} size={20} />
                <span className="hig-vm-count" aria-hidden="true">{participants.length + 1}</span>
              </IconButton>
            </LiquidGlass>
          </motion.header>
        )}
      </AnimatePresence>

      {/* 视频网格 + 参与者侧栏 */}
      <div className="relative flex-1 flex min-h-0">
        <div className="flex-1 p-2 sm:p-4 overflow-auto flex items-center justify-center">
          <div
            className={`grid gap-2 sm:gap-4 w-full max-w-7xl transition-all duration-300 ${
              allStreams.length === 1
                ? 'grid-cols-1 aspect-[9/16] sm:aspect-video max-h-full'
                : allStreams.length === 2
                  ? isTouchLandscape
                    ? 'grid-cols-2 aspect-[32/9] max-h-full'
                    : 'grid-cols-1 sm:grid-cols-2 aspect-[9/32] sm:aspect-[32/9] max-h-full'
                  : gridLayoutClass
            }`}
          >
            {allStreams.map((item, index) => {
              const videoTracks = item.stream?.getVideoTracks() || []
              const hasVideo = videoTracks.length > 0 && videoTracks[0]?.enabled
              const isActive = activeVideoId === item.id
              const isLocal = item.isLocal

              return (
                <motion.div
                  key={item.id}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: index * 0.05, duration: 0.2 }}
                  onClick={(e) => {
                    e.stopPropagation()
                    setActiveVideoId(isActive ? null : item.id)
                  }}
                  className="hig-vm-tile"
                  data-testid={isLocal ? 'vm-tile-local' : `vm-tile-${item.id}`}
                  data-active={isActive ? 'true' : undefined}
                  data-speaking={item.isSpeaking ? 'true' : undefined}
                >
                  {/* 远端音频：独立于视频 track，必须单独渲染 */}
                  {!isLocal && 'audioStream' in item && item.audioStream && (
                    <audio
                      autoPlay
                      playsInline
                      ref={(el) => {
                        if (el && item.audioStream) el.srcObject = item.audioStream
                      }}
                      style={{ display: 'none' }}
                    />
                  )}
                  {hasVideo ? (
                    <video
                      ref={isLocal ? localVideoRef : (el) => {
                        if (el && !isLocal && item.stream) el.srcObject = item.stream
                      }}
                      autoPlay
                      muted={isLocal}
                      playsInline
                      className="hig-vm-tile-video"
                    />
                  ) : (
                    <div className="hig-vm-tile-placeholder">
                      <span className="hig-vm-tile-initial">{(item.name?.[0] || '?').toUpperCase()}</span>
                      <Text as="p" variant="callout">{item.name}</Text>
                    </div>
                  )}
                  <div className="hig-vm-tile-overlay">
                    <span className="hig-vm-tile-label">
                      <Text as="span" variant="footnote" className="hig-vm-truncate">{item.name}</Text>
                      {item.isLocal && <span className="hig-badge" data-variant="tint">{t('meeting.me')}</span>}
                    </span>
                    <span className="hig-vm-tile-signals">
                      {item.isSpeaking && (
                        <span className="hig-vm-signal">
                          <Glyph icon={Mic} size={17} />
                        </span>
                      )}
                      {item.isLocal && isMuted && (
                        <span className="hig-vm-signal" data-off="true">
                          <Glyph icon={MicOff} size={17} />
                        </span>
                      )}
                    </span>
                  </div>
                </motion.div>
              )
            })}
          </div>
        </div>

        {/* 参与者侧栏：桌面内联 260px；手机底部抽屉；横屏触屏右侧抽屉 */}
        <AnimatePresence>
          {showParticipants && (
            <>
              {(isTouchLandscape || isMobileViewport) && (
                <motion.button
                  type="button"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  className="hig-vm-scrim"
                  onClick={() => setShowParticipants(false)}
                  aria-label={closeParticipantsLabel}
                />
              )}
              <motion.aside
                drag={isMobileViewport && !isTouchLandscape ? 'y' : false}
                dragDirectionLock
                dragElastic={MOBILE_INTERACTIONS.drawerDragElastic}
                dragConstraints={{ top: 0, bottom: 0 }}
                onDragEnd={(_, info) => {
                  if (!isMobileViewport || isTouchLandscape) return
                  if (info.offset.y > MOBILE_INTERACTIONS.drawerCloseOffsetY || info.velocity.y > MOBILE_INTERACTIONS.drawerCloseVelocityY) {
                    setShowParticipants(false)
                  }
                }}
                initial={
                  isTouchLandscape
                    ? { x: '100%', opacity: 0 }
                    : isMobileViewport
                      ? { y: '100%', opacity: 0 }
                      : { width: 0, opacity: 0 }
                }
                animate={
                  isTouchLandscape
                    ? { x: 0, opacity: 1 }
                    : isMobileViewport
                      ? { y: 0, opacity: 1 }
                      : { width: 260, opacity: 1 }
                }
                exit={
                  isTouchLandscape
                    ? { x: '100%', opacity: 0 }
                    : isMobileViewport
                      ? { y: '100%', opacity: 0 }
                      : { width: 0, opacity: 0 }
                }
                transition={{ type: 'spring', damping: 28, stiffness: 300 }}
                className={`hig-vm-aside ${
                  isTouchLandscape ? 'hig-vm-aside-drawer' : isMobileViewport ? 'hig-vm-aside-sheet' : 'hig-vm-aside-inline'
                }`}
                data-testid="vm-participants"
              >
                <LiquidGlass
                  variant="clear"
                  dim
                  className="hig-vm-aside-glass"
                  radius={isMobileViewport && !isTouchLandscape ? '22px 22px 0 0' : 'var(--r-window)'}
                >
                  <div className="hig-vm-aside-scroll">
                    {isMobileViewport && !isTouchLandscape && (
                      <div className="hig-vm-drawer-handle-wrap">
                        <div className="hig-vm-drawer-handle" />
                      </div>
                    )}
                    <div className="hig-vm-aside-header">
                      <Text as="h3" variant="headline">{participantsLabel}</Text>
                      <IconButton
                        label={closeParticipantsLabel}
                        title={closeParticipantsLabel}
                        variant="glass"
                        className="hig-vm-ctl"
                        onClick={() => setShowParticipants(false)}
                      >
                        <Glyph icon={X} size={17} />
                      </IconButton>
                    </div>
                    <ul className="hig-vm-participants">
                      <li
                        className="hig-vm-participant"
                        data-testid="vm-participant-local"
                        data-speaking={isSpeaking ? 'true' : undefined}
                      >
                        <Avatar name={displayName} size={36} />
                        <span className="hig-vm-participant-main">
                          <Text as="span" variant="body" className="hig-vm-truncate">{displayName}</Text>
                          <span className="hig-vm-tags">
                            <span className="hig-badge" data-variant="tint">{t('meeting.me')}</span>
                            {isCreatorRef.current && (
                              <span className="hig-badge" data-variant="neutral">{t('meeting.host')}</span>
                            )}
                          </span>
                        </span>
                        {isSpeaking && <Dot color="var(--sys-green)" className="hig-vm-speaking-dot" />}
                      </li>
                      {remoteStreams.map((rs) => {
                        // 信令下发的头像地址是相对路径（见 backend-docs/webrtc/WebRTC房间.md:265 / :302），
                        // 这里统一转成绝对 URL 再交给 Avatar；toAbsoluteApiUrl 对已是绝对地址的输入是幂等的。
                        // 这一段没有单测覆盖：remoteStreams 只会在 RTCPeerConnection ontrack 之后才有数据。
                        // 发送侧的 toApiRelativePath 由 __tests__/VideoMeeting.test.tsx 钉住。
                        const peerAvatar = toAbsoluteApiUrl(rs.participant.user_info.avatar_url)
                        return (
                          <li
                            key={rs.peerId}
                            className="hig-vm-participant"
                            data-testid={`vm-participant-${rs.peerId}`}
                            data-speaking={rs.isSpeaking ? 'true' : undefined}
                          >
                            <Avatar name={rs.participant.name} src={peerAvatar} size={36} />
                            <span className="hig-vm-participant-main">
                              <Text as="span" variant="body" className="hig-vm-truncate">{rs.participant.name}</Text>
                              {rs.participant.is_creator && (
                                <span className="hig-vm-tags">
                                  <span className="hig-badge" data-variant="neutral">{t('meeting.host')}</span>
                                </span>
                              )}
                            </span>
                            {rs.isSpeaking && <Dot color="var(--sys-green)" className="hig-vm-speaking-dot" />}
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                </LiquidGlass>
              </motion.aside>
            </>
          )}
        </AnimatePresence>
      </div>

      {/* 底部控制栏：麦克风 / 摄像头 / 挂断 / 共享屏幕（手机：共享设置） */}
      <AnimatePresence>
        {showControls && (
          <motion.footer
            initial={{ y: 100, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 100, opacity: 0 }}
            transition={{ duration: 0.2 }}
            className="mobile-bottom-safe hig-vm-footer"
          >
            <LiquidGlass variant="clear" dim className="hig-vm-bar">
              <IconButton
                label={micLabel}
                title={micLabel}
                variant="glass"
                size="large"
                className="hig-vm-ctl"
                data-testid="vm-mic"
                data-off={isMuted ? 'true' : undefined}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleMute()
                }}
              >
                <Glyph icon={isMuted ? MicOff : Mic} size={20} />
              </IconButton>
              <IconButton
                label={cameraLabel}
                title={cameraLabel}
                variant="glass"
                size="large"
                className="hig-vm-ctl"
                data-testid="vm-camera"
                data-off={!isVideoEnabled ? 'true' : undefined}
                onClick={(e) => {
                  e.stopPropagation()
                  toggleVideo()
                }}
              >
                <Glyph icon={isVideoEnabled ? Video : VideoOff} size={20} />
              </IconButton>
              <IconButton
                label={leaveLabel}
                title={leaveLabel}
                variant="prominent"
                size="large"
                className="hig-vm-leave"
                data-testid="vm-leave"
                onClick={(e) => {
                  e.stopPropagation()
                  leaveMeeting()
                }}
              >
                <Glyph icon={PhoneOff} size={24} />
              </IconButton>
              <IconButton
                label={screenShareLabel}
                title={screenShareLabel}
                variant="glass"
                size="large"
                className="hig-vm-ctl hig-vm-desktop-only"
                data-testid="vm-share"
                data-active={isScreenSharing ? 'true' : undefined}
                onClick={(e) => {
                  e.stopPropagation()
                  if (isScreenSharing) {
                    toggleScreenShare()
                  } else {
                    setShowScreenShareSettings(true)
                  }
                }}
              >
                <Glyph icon={Monitor} size={20} />
              </IconButton>
              {/* 手机更多菜单：共享设置 */}
              <IconButton
                label={screenShareSettingsLabel}
                title={screenShareSettingsLabel}
                variant="glass"
                size="large"
                className="hig-vm-ctl hig-vm-mobile-only"
                data-testid="vm-share-settings-mobile"
                onClick={(e) => {
                  e.stopPropagation()
                  setShowScreenShareSettings(true)
                }}
              >
                <Glyph icon={Settings} size={20} />
              </IconButton>
            </LiquidGlass>
          </motion.footer>
        )}
      </AnimatePresence>

      {/* 屏幕共享设置 */}
      <Sheet
        open={showScreenShareSettings}
        onClose={() => setShowScreenShareSettings(false)}
        title={screenShareSettingsLabel}
        footer={
          <Button
            variant="prominent"
            onClick={() => {
              setShowScreenShareSettings(false)
              toggleScreenShare(screenShareSettings)
            }}
          >
            {t('meeting.screenShare.start')}
          </Button>
        }
      >
        <div className="hig-vm-sheet" data-testid="vm-share-settings">
          <Text as="p" variant="callout" tone="secondary">{t('meeting.screenShare.description')}</Text>
          <SectionHeader>{t('meeting.screenShare.resolution')}</SectionHeader>
          <Section>
            {(['1080p', '2k', '4k'] as ScreenShareResolution[]).map((res) => {
              const available = availableResolutions.includes(res)
              const { width, height } = RESOLUTION_MAP[res]
              const selected = screenShareSettings.resolution === res
              return (
                <Row
                  key={res}
                  title={res}
                  subtitle={`${width}×${height}`}
                  disabled={!available}
                  selected={selected}
                  chevron={false}
                  accessory={selected ? <Glyph icon={Check} size={17} /> : undefined}
                  onClick={() => setScreenShareSettings((s) => ({ ...s, resolution: res }))}
                />
              )
            })}
          </Section>
          <SectionHeader>{t('meeting.screenShare.frameRate')}</SectionHeader>
          <SegmentedControl
            label={t('meeting.screenShare.frameRate')}
            options={[
              { value: '60', label: '60 FPS' },
              { value: '120', label: '120 FPS' },
            ]}
            value={String(screenShareSettings.frameRate)}
            onChange={(value) => setScreenShareSettings((s) => ({ ...s, frameRate: Number(value) as ScreenShareFrameRate }))}
          />
        </div>
      </Sheet>

      {/* 媒体权限被拒绝指引 */}
      <Sheet
        open={showPermissionGuide}
        onClose={() => setShowPermissionGuide(false)}
        title={
          <span className="hig-vm-sheet-title">
            <Glyph icon={ShieldAlert} size={20} />
            {t('meeting.permission.title')}
          </span>
        }
        footer={
          <>
            <Button variant="gray" onClick={() => setShowPermissionGuide(false)}>
              {t('meeting.permission.later')}
            </Button>
            <Button
              variant="prominent"
              onClick={() => {
                window.location.reload()
              }}
            >
              {t('meeting.permission.reload')}
            </Button>
          </>
        }
      >
        <div className="hig-vm-sheet" data-testid="vm-permission-guide">
          <Text as="p" variant="callout" tone="secondary">
            {mediaError?.message || t('meeting.permission.fallback')}
          </Text>
          <div className="hig-vm-steps">
            <Glyph icon={AlertTriangle} size={20} />
            <div className="hig-vm-steps-body">
              <Text as="p" variant="headline">{t('meeting.permission.stepsTitle')}</Text>
              <ol className="hig-vm-steps-list">
                <li>{t('meeting.permission.step1')}</li>
                <li>{t('meeting.permission.step2')}</li>
                <li>{t('meeting.permission.step3')}</li>
                <li>{t('meeting.permission.step4')}</li>
              </ol>
              <Text as="p" variant="footnote" tone="secondary">
                {withNodes(t('meeting.permission.deployHint'), {
                  file: <code>_headers</code>,
                  policy: <code>camera=(self), microphone=(self)</code>,
                })}
              </Text>
            </div>
          </div>
        </div>
      </Sheet>
    </div>
  )
}
