import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import AgoraRTC, {
  ConnectionState,
  IAgoraRTCClient,
  IAgoraRTCRemoteUser,
  ICameraVideoTrack,
  ILocalAudioTrack,
  ILocalVideoTrack,
  IMicrophoneAudioTrack,
  IRemoteVideoTrack,
  NetworkQuality,
} from 'agora-rtc-sdk-ng';
import {
  AlertTriangle,
  BookOpen,
  Check,
  CheckCircle2,
  Clock,
  Maximize2,
  Mic,
  MicOff,
  Minimize2,
  MonitorUp,
  PhoneOff,
  Play,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
  Video,
  VideoOff,
  Volume2,
  Wifi,
  X,
} from 'lucide-react';
import { collection, doc, onSnapshot } from 'firebase/firestore';
import { LESSON_ETIQUETTE } from '../data/academyData';
import { QURAN_SURAHS } from '../data/quranData';
import { useAcademy } from '../context/AcademyContext';
import { db } from '../lib/firebase';
import {
  AgoraTokenResponse,
  LessonAttendanceRecord,
  LessonParticipant,
  LessonSession,
} from '../types/academy';

AgoraRTC.setLogLevel(3); // Warn & error only in production browser console

interface VideoTileProps {
  track: ILocalVideoTrack | IRemoteVideoTrack | ICameraVideoTrack | null | undefined;
  displayName: string;
  roleLabel: string;
  audioEnabled: boolean;
  videoEnabled: boolean;
  isLocal?: boolean;
  isScreenShare?: boolean;
  isTeacher?: boolean;
  compact?: boolean;
}

const AgoraVideoTile: React.FC<VideoTileProps> = ({
  track,
  displayName,
  roleLabel,
  audioEnabled,
  videoEnabled,
  isLocal = false,
  isScreenShare = false,
  isTeacher = false,
  compact = false,
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !track || !videoEnabled) return;
    try {
      track.play(el, { fit: isScreenShare ? 'contain' : 'cover', mirror: isLocal && !isScreenShare });
    } catch {
      // track may have been closed concurrently
    }
    return () => {
      try {
        track.stop();
      } catch {
        // ignore
      }
    };
  }, [track, videoEnabled, isLocal, isScreenShare]);

  const initialChar = displayName.trim().charAt(0) || 'م';

  return (
    <div
      className={`relative overflow-hidden rounded-2xl border transition-colors ${
        isScreenShare
          ? 'bg-[#051B14] border-[#B88E44]/70 min-h-[280px] sm:min-h-[380px] h-full'
          : isTeacher
          ? 'bg-[#092C22] border-[#D4B475]/55'
          : 'bg-[#0D382B] border-[#FAF7F0]/15'
      } ${compact ? 'min-h-[140px] sm:min-h-[160px]' : 'min-h-[220px] sm:min-h-[280px] h-full'}`}
    >
      <div
        ref={containerRef}
        className={`w-full h-full ${videoEnabled && track ? 'block' : 'hidden'}`}
      />

      {(!videoEnabled || !track) && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-4 text-center">
          <div
            className={`w-16 h-16 sm:w-20 sm:h-20 rounded-full flex items-center justify-center font-display text-2xl sm:text-3xl font-bold border ${
              isTeacher
                ? 'bg-[#0D4A38] border-[#D4B475]/70 text-[#FAF7F0]'
                : 'bg-[#124D3C] border-[#FAF7F0]/25 text-[#FAF7F0]'
            }`}
          >
            {initialChar}
          </div>
          <div className="space-y-0.5">
            <p className="text-sm font-semibold text-[#FAF7F0]">{displayName}</p>
            <p className="text-xs text-[#D4B475]">الكاميرا مغلقة</p>
          </div>
        </div>
      )}

      {/* Subtle Bottom Bar Overlay */}
      <div className="absolute inset-x-0 bottom-0 px-3 py-2.5 bg-gradient-to-t from-[#051B14]/90 via-[#051B14]/55 to-transparent flex items-center justify-between gap-2 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          <span
            className={`px-2 py-0.5 rounded font-medium shrink-0 ${
              isScreenShare
                ? 'bg-[#B88E44] text-[#051B14]'
                : isTeacher
                ? 'bg-[#D4B475]/20 text-[#D4B475] border border-[#D4B475]/40'
                : 'bg-[#FAF7F0]/10 text-[#FAF7F0]/90'
            }`}
          >
            {roleLabel}
          </span>
          <span className="font-medium text-[#FAF7F0] truncate">
            {displayName}
            {isLocal && !isScreenShare ? ' (أنت)' : ''}
          </span>
        </div>

        {!isScreenShare && (
          <div className="flex items-center gap-1.5 shrink-0">
            <span
              title={audioEnabled ? 'الميكروفون مفتوح' : 'الميكروفون مكتوم'}
              className={`w-6 h-6 rounded-full flex items-center justify-center ${
                audioEnabled ? 'bg-[#0D4A38] text-[#FAF7F0]' : 'bg-[#8F2D2D] text-[#FAF7F0]'
              }`}
            >
              {audioEnabled ? <Mic className="w-3.5 h-3.5" /> : <MicOff className="w-3.5 h-3.5" />}
            </span>
          </div>
        )}
      </div>
    </div>
  );
};

function formatElapsed(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function getNetworkQualityText(q: NetworkQuality | null): {
  label: string;
  tone: 'good' | 'warn' | 'bad' | 'neutral';
} {
  if (!q) return { label: 'جاري القياس', tone: 'neutral' };
  const worst = Math.max(q.uplinkNetworkQuality, q.downlinkNetworkQuality);
  if (worst === 0) return { label: 'جاري القياس', tone: 'neutral' };
  if (worst <= 2) return { label: 'ممتازة', tone: 'good' };
  if (worst === 3) return { label: 'جيدة', tone: 'warn' };
  return { label: 'ضعيفة', tone: 'bad' };
}

export const AgoraClassroomModal: React.FC = () => {
  const {
    auth,
    firebaseUser,
    activeClassroomLesson,
    closeClassroom,
    getClassroomToken,
    startLiveLesson,
    endLiveLesson,
    updateParticipantPresence,
    admitWaitingStudent,
    markStudentAttendance,
    agoraUsage,
    coursesCatalog,
  } = useAcademy();

  const modalRootRef = useRef<HTMLDivElement | null>(null);
  const mainClientRef = useRef<IAgoraRTCClient | null>(null);
  const screenClientRef = useRef<IAgoraRTCClient | null>(null);
  const localAudioTrackRef = useRef<IMicrophoneAudioTrack | null>(null);
  const localVideoTrackRef = useRef<ICameraVideoTrack | null>(null);
  const screenVideoTrackRef = useRef<ILocalVideoTrack | null>(null);
  const screenAudioTrackRef = useRef<ILocalAudioTrack | null>(null);
  const isJoiningRef = useRef(false);
  const joinedChannelRef = useRef(false);

  // Live Firestore states for this lesson
  const [liveLesson, setLiveLesson] = useState<LessonSession | null>(activeClassroomLesson);
  const [participants, setParticipants] = useState<LessonParticipant[]>([]);
  const [attendanceMap, setAttendanceMap] = useState<Record<string, LessonAttendanceRecord>>({});

  // Media & Classroom phase states
  const [phase, setPhase] = useState<'lobby' | 'joining' | 'live'>('lobby');
  const [micEnabled, setMicEnabled] = useState(true);
  const [camEnabled, setCamEnabled] = useState(true);
  const [screenSharing, setScreenSharing] = useState(false);
  const [micVolume, setMicVolume] = useState(0);
  const [cameras, setCameras] = useState<MediaDeviceInfo[]>([]);
  const [microphones, setMicrophones] = useState<MediaDeviceInfo[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState('');
  const [selectedMicId, setSelectedMicId] = useState('');
  const [deviceError, setDeviceError] = useState('');

  // Track refs reflected in state for UI re-renders
  const [localVideoTrackState, setLocalVideoTrackState] = useState<ICameraVideoTrack | null>(null);
  const [screenVideoTrackState, setScreenVideoTrackState] = useState<ILocalVideoTrack | null>(null);
  const [remoteUsers, setRemoteUsers] = useState<IAgoraRTCRemoteUser[]>([]);

  // Connection & Quota states
  const [connState, setConnState] = useState<ConnectionState>('DISCONNECTED');
  const [networkQuality, setNetworkQuality] = useState<NetworkQuality | null>(null);
  const [tokenMeta, setTokenMeta] = useState<AgoraTokenResponse | null>(null);
  const [classroomError, setClassroomError] = useState<{ code?: string; message: string } | null>(
    null
  );
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);

  // Student checklist & UI drawers
  const [checklist, setChecklist] = useState<boolean[]>([true, false, false, false]);
  const [sidePanel, setSidePanel] = useState<'none' | 'participants' | 'quran' | 'notes'>('none');
  const [selectedSurahNum, setSelectedSurahNum] = useState<number>(1);

  // Teacher End-Lesson & Attendance confirmation dialog
  const [showEndDialog, setShowEndDialog] = useState(false);
  const [tajweedNote, setTajweedNote] = useState('');
  const [nextAssignment, setNextAssignment] = useState('');
  const [evaluationScore, setEvaluationScore] = useState('ممتاز');
  const [studentAttendanceDraft, setStudentAttendanceDraft] = useState<
    Record<string, { name: string; status: 'present' | 'absent'; note: string }>
  >({});
  const [endingLesson, setEndingLesson] = useState(false);

  const lessonId = activeClassroomLesson?.id ?? '';
  const isTeacher =
    Boolean(auth && liveLesson) &&
    (auth?.uid === liveLesson?.teacherId || auth?.role === 'teacher');
  const isAdmin = auth?.role === 'super_admin' || auth?.role === 'admin';
  const canControlLesson = Boolean(isTeacher || isAdmin);

  // Sync live lesson, participants, and attendance subcollections from Firestore
  useEffect(() => {
    if (!lessonId || !firebaseUser) return;
    setLiveLesson(activeClassroomLesson);

    const unsubLesson = onSnapshot(doc(db, 'lessons', lessonId), (snap) => {
      if (snap.exists()) {
        const d = snap.data();
        setLiveLesson((prev) => ({
          ...(prev || activeClassroomLesson!),
          id: snap.id,
          enrollmentId: d.enrollmentId,
          studentId: d.studentId,
          studentIds: Array.isArray(d.studentIds) ? d.studentIds : [d.studentId],
          studentName: d.studentName,
          teacherId: d.teacherId,
          teacherName: d.teacherName,
          courseId: d.courseId,
          lessonType: d.lessonType ?? 'one_to_one',
          agoraChannel: d.agoraChannel ?? `iqra_${snap.id}`,
          lessonTitle: d.lessonTitle,
          lessonNumber: d.lessonNumber,
          dateLabel: d.dateLabel,
          timeLabel: d.timeLabel,
          status: d.status,
          attendanceStatus: d.attendanceStatus,
          durationMinutes: d.durationMinutes,
          tajweedNote: d.tajweedNote,
          nextAssignment: d.nextAssignment,
          evaluationScore: d.evaluationScore,
        }));
      }
    });

    const unsubParts = onSnapshot(collection(db, 'lessons', lessonId, 'participants'), (snap) => {
      const list: LessonParticipant[] = snap.docs.map((p) => {
        const d = p.data();
        return {
          uid: d.uid ?? p.id,
          displayName: d.displayName ?? 'مشارك',
          role: d.role ?? 'student',
          state: d.state ?? 'waiting',
          audioEnabled: Boolean(d.audioEnabled),
          videoEnabled: Boolean(d.videoEnabled),
          screenSharing: Boolean(d.screenSharing),
        };
      });
      setParticipants(list);
    });

    const unsubAtt = onSnapshot(collection(db, 'lessons', lessonId, 'attendance'), (snap) => {
      const map: Record<string, LessonAttendanceRecord> = {};
      snap.docs.forEach((a) => {
        const d = a.data();
        map[a.id] = {
          lessonId: d.lessonId ?? lessonId,
          studentId: d.studentId ?? a.id,
          studentName: d.studentName ?? 'طالب',
          enrollmentId: d.enrollmentId,
          status: d.status ?? 'waiting',
          durationMinutes: Number(d.durationMinutes ?? 0),
          teacherNote: d.teacherNote,
          recordedByUid: d.recordedByUid ?? '',
        };
      });
      setAttendanceMap(map);
    });

    return () => {
      unsubLesson();
      unsubParts();
      unsubAtt();
    };
  }, [lessonId, firebaseUser, activeClassroomLesson]);

  // Initialize local camera/mic preview & device list on open
  useEffect(() => {
    if (!lessonId) return;
    let active = true;

    const initDevicesAndPreview = async () => {
      try {
        setDeviceError('');
        const [micTrack, camTrack] = await Promise.all([
          AgoraRTC.createMicrophoneAudioTrack().catch(() => null),
          AgoraRTC.createCameraVideoTrack().catch(() => null),
        ]);

        if (!active) {
          micTrack?.stop();
          micTrack?.close();
          camTrack?.stop();
          camTrack?.close();
          return;
        }

        if (!micTrack && !camTrack) {
          setDeviceError(
            'تعذر الوصول إلى الكاميرا أو الميكروفون. يمكنك التحقق من أذونات المتصفح أو المتابعة في وضع الاستماع.'
          );
          setMicEnabled(false);
          setCamEnabled(false);
        } else {
          if (micTrack) {
            localAudioTrackRef.current = micTrack;
            setMicEnabled(true);
          } else {
            setMicEnabled(false);
          }
          if (camTrack) {
            localVideoTrackRef.current = camTrack;
            setLocalVideoTrackState(camTrack);
            setCamEnabled(true);
          } else {
            setCamEnabled(false);
          }
        }

        try {
          const [cams, mics] = await Promise.all([
            AgoraRTC.getCameras(),
            AgoraRTC.getMicrophones(),
          ]);
          if (!active) return;
          setCameras(cams);
          setMicrophones(mics);
          if (cams[0]?.deviceId) setSelectedCameraId(cams[0].deviceId);
          if (mics[0]?.deviceId) setSelectedMicId(mics[0].deviceId);
        } catch {
          // enumerate devices optional
        }
      } catch {
        if (active) {
          setDeviceError('تعذر تهيئة أجهزة الصوت والصورة. تأكد من منح المتصفح إذن الكاميرا والميكروفون.');
        }
      }
    };

    void initDevicesAndPreview();

    // Sync student initial waiting-room presence
    if (auth && auth.role === 'student') {
      void updateParticipantPresence(lessonId, {
        state: 'waiting',
        audioEnabled: true,
        videoEnabled: true,
        screenSharing: false,
      });
    }

    return () => {
      active = false;
    };
  }, [lessonId]);

  // Poll live microphone volume level in pre-join lobby
  useEffect(() => {
    if (phase !== 'lobby' || !micEnabled) {
      setMicVolume(0);
      return;
    }
    const timer = window.setInterval(() => {
      const track = localAudioTrackRef.current;
      if (track) {
        try {
          setMicVolume(Math.min(100, Math.round(track.getVolumeLevel() * 140)));
        } catch {
          setMicVolume(0);
        }
      }
    }, 150);
    return () => window.clearInterval(timer);
  }, [phase, micEnabled]);

  // Elapsed timer while live
  useEffect(() => {
    if (phase !== 'live') return;
    const timer = window.setInterval(() => {
      setElapsedSeconds((prev) => prev + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [phase]);

  // Fullscreen listener
  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const teardownAgora = useCallback(
    async (markLeft = true) => {
      joinedChannelRef.current = false;
      try {
        if (screenVideoTrackRef.current) {
          screenVideoTrackRef.current.stop();
          screenVideoTrackRef.current.close();
          screenVideoTrackRef.current = null;
          setScreenVideoTrackState(null);
        }
        if (screenAudioTrackRef.current) {
          screenAudioTrackRef.current.stop();
          screenAudioTrackRef.current.close();
          screenAudioTrackRef.current = null;
        }
        if (screenClientRef.current) {
          await screenClientRef.current.leave().catch(() => undefined);
          screenClientRef.current.removeAllListeners();
          screenClientRef.current = null;
        }
      } catch {
        // ignore screen cleanup error
      }

      try {
        if (localAudioTrackRef.current) {
          localAudioTrackRef.current.stop();
          localAudioTrackRef.current.close();
          localAudioTrackRef.current = null;
        }
        if (localVideoTrackRef.current) {
          localVideoTrackRef.current.stop();
          localVideoTrackRef.current.close();
          localVideoTrackRef.current = null;
          setLocalVideoTrackState(null);
        }
        if (mainClientRef.current) {
          await mainClientRef.current.leave().catch(() => undefined);
          mainClientRef.current.removeAllListeners();
          mainClientRef.current = null;
        }
      } catch {
        // ignore main cleanup error
      }

      setRemoteUsers([]);
      setScreenSharing(false);
      setConnState('DISCONNECTED');

      if (markLeft && lessonId) {
        await updateParticipantPresence(lessonId, {
          state: 'left',
          audioEnabled: false,
          videoEnabled: false,
          screenSharing: false,
        });
      }
    },
    [lessonId, updateParticipantPresence]
  );

  // Automatic cleanup if modal unmounts unexpectedly
  useEffect(() => {
    return () => {
      void teardownAgora(true);
    };
  }, [teardownAgora]);

  const handleLeaveAndClose = async () => {
    if (document.fullscreenElement) {
      await document.exitFullscreen().catch(() => undefined);
    }
    await teardownAgora(true);
    closeClassroom();
  };

  const joinAgoraChannel = useCallback(async () => {
    if (!lessonId || !auth || isJoiningRef.current || joinedChannelRef.current) return;
    isJoiningRef.current = true;
    setPhase('joining');
    setClassroomError(null);

    try {
      // Teacher starts the live lesson in Firestore so waiting students are cleared server-side
      if (canControlLesson && liveLesson?.status === 'scheduled') {
        await startLiveLesson(lessonId);
      }

      const tokenRes = await getClassroomToken(lessonId, 'main');
      setTokenMeta(tokenRes);

      const client = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      mainClientRef.current = client;

      const syncUsers = () => {
        setRemoteUsers([...client.remoteUsers]);
      };

      client.on('user-published', async (user, mediaType) => {
        try {
          await client.subscribe(user, mediaType);
          if (mediaType === 'audio') {
            user.audioTrack?.play();
          }
          syncUsers();
        } catch {
          // ignore transient subscription failure
        }
      });

      client.on('user-unpublished', () => {
        syncUsers();
      });

      client.on('user-left', () => {
        syncUsers();
      });

      client.on('connection-state-change', (curState) => {
        setConnState(curState);
      });

      client.on('network-quality', (stats) => {
        setNetworkQuality(stats);
      });

      client.on('token-privilege-will-expire', async () => {
        try {
          const fresh = await getClassroomToken(lessonId, 'main');
          setTokenMeta(fresh);
          await client.renewToken(fresh.token);
        } catch {
          setClassroomError({
            message: 'تعذر تجديد تصريح الاتصال المؤقت. يرجى الخروج وإعادة الدخول.',
          });
        }
      });

      await client.join(
        tokenRes.appId,
        tokenRes.channelName,
        tokenRes.token,
        tokenRes.rtcAccount
      );
      joinedChannelRef.current = true;
      setConnState('CONNECTED');

      const toPublish: (ILocalAudioTrack | ILocalVideoTrack)[] = [];
      if (localAudioTrackRef.current) {
        await localAudioTrackRef.current.setEnabled(micEnabled);
        if (micEnabled) toPublish.push(localAudioTrackRef.current);
      }
      if (localVideoTrackRef.current) {
        await localVideoTrackRef.current.setEnabled(camEnabled);
        if (camEnabled) toPublish.push(localVideoTrackRef.current);
      }
      if (toPublish.length > 0) {
        await client.publish(toPublish);
      }

      syncUsers();
      setPhase('live');

      await updateParticipantPresence(lessonId, {
        state: 'in_room',
        audioEnabled: micEnabled && Boolean(localAudioTrackRef.current),
        videoEnabled: camEnabled && Boolean(localVideoTrackRef.current),
        screenSharing: false,
      });
    } catch (err) {
      const typed = err as Error & { code?: string };
      setClassroomError({
        code: typed.code,
        message: typed.message || 'تعذر الاتصال بغرفة الحصة المباشرة.',
      });
      if (mainClientRef.current) {
        await mainClientRef.current.leave().catch(() => undefined);
        mainClientRef.current.removeAllListeners();
        mainClientRef.current = null;
      }
      joinedChannelRef.current = false;
      setPhase('lobby');
    } finally {
      isJoiningRef.current = false;
    }
  }, [
    lessonId,
    auth,
    canControlLesson,
    liveLesson?.status,
    startLiveLesson,
    getClassroomToken,
    micEnabled,
    camEnabled,
    updateParticipantPresence,
  ]);

  // If teacher explicitly admits a student from the waiting queue while lesson is in_progress
  const myParticipantRecord = participants.find((p) => p.uid === auth?.uid);
  useEffect(() => {
    if (
      auth?.role === 'student' &&
      phase === 'lobby' &&
      liveLesson?.status === 'in_progress' &&
      myParticipantRecord?.state === 'in_room' &&
      !isJoiningRef.current &&
      !joinedChannelRef.current &&
      !classroomError
    ) {
      void joinAgoraChannel();
    }
  }, [
    auth?.role,
    phase,
    liveLesson?.status,
    myParticipantRecord?.state,
    classroomError,
    joinAgoraChannel,
  ]);

  const handleToggleMic = async () => {
    const next = !micEnabled;
    const track = localAudioTrackRef.current;
    if (track) {
      await track.setEnabled(next);
      if (phase === 'live' && mainClientRef.current) {
        if (next) {
          const isPub = mainClientRef.current.localTracks.some((t) => t === track);
          if (!isPub) await mainClientRef.current.publish([track]).catch(() => undefined);
        }
      }
    }
    setMicEnabled(next);
    if (lessonId) {
      void updateParticipantPresence(lessonId, {
        state: phase === 'live' ? 'in_room' : 'waiting',
        audioEnabled: next,
        videoEnabled: camEnabled,
        screenSharing,
      });
    }
  };

  const handleToggleCam = async () => {
    const next = !camEnabled;
    const track = localVideoTrackRef.current;
    if (track) {
      await track.setEnabled(next);
      if (phase === 'live' && mainClientRef.current) {
        if (next) {
          const isPub = mainClientRef.current.localTracks.some((t) => t === track);
          if (!isPub) await mainClientRef.current.publish([track]).catch(() => undefined);
        }
      }
    }
    setCamEnabled(next);
    if (lessonId) {
      void updateParticipantPresence(lessonId, {
        state: phase === 'live' ? 'in_room' : 'waiting',
        audioEnabled: micEnabled,
        videoEnabled: next,
        screenSharing,
      });
    }
  };

  const handleSwitchCamera = async (deviceId: string) => {
    setSelectedCameraId(deviceId);
    if (localVideoTrackRef.current) {
      await localVideoTrackRef.current.setDevice(deviceId).catch(() => undefined);
    }
  };

  const handleSwitchMic = async (deviceId: string) => {
    setSelectedMicId(deviceId);
    if (localAudioTrackRef.current) {
      await localAudioTrackRef.current.setDevice(deviceId).catch(() => undefined);
    }
  };

  const stopScreenShare = useCallback(async () => {
    try {
      if (screenVideoTrackRef.current) {
        screenVideoTrackRef.current.stop();
        screenVideoTrackRef.current.close();
        screenVideoTrackRef.current = null;
        setScreenVideoTrackState(null);
      }
      if (screenAudioTrackRef.current) {
        screenAudioTrackRef.current.stop();
        screenAudioTrackRef.current.close();
        screenAudioTrackRef.current = null;
      }
      if (screenClientRef.current) {
        await screenClientRef.current.leave().catch(() => undefined);
        screenClientRef.current.removeAllListeners();
        screenClientRef.current = null;
      }
    } finally {
      setScreenSharing(false);
      if (lessonId) {
        void updateParticipantPresence(lessonId, {
          state: phase === 'live' ? 'in_room' : 'waiting',
          audioEnabled: micEnabled,
          videoEnabled: camEnabled,
          screenSharing: false,
        });
      }
    }
  }, [lessonId, phase, micEnabled, camEnabled, updateParticipantPresence]);

  const handleToggleScreenShare = async () => {
    if (screenSharing) {
      await stopScreenShare();
      return;
    }
    if (!lessonId || phase !== 'live') return;

    try {
      const screenTrackResult = await AgoraRTC.createScreenVideoTrack(
        { encoderConfig: '1080p_1' },
        'auto'
      );
      const videoTrack = Array.isArray(screenTrackResult) ? screenTrackResult[0] : screenTrackResult;
      const audioTrack = Array.isArray(screenTrackResult) ? screenTrackResult[1] : null;

      screenVideoTrackRef.current = videoTrack;
      screenAudioTrackRef.current = audioTrack;
      setScreenVideoTrackState(videoTrack);

      const screenToken = await getClassroomToken(lessonId, 'screen');
      const sClient = AgoraRTC.createClient({ mode: 'rtc', codec: 'vp8' });
      screenClientRef.current = sClient;

      videoTrack.on('track-ended', () => {
        void stopScreenShare();
      });

      await sClient.join(
        screenToken.appId,
        screenToken.channelName,
        screenToken.token,
        screenToken.rtcAccount
      );
      await sClient.publish(audioTrack ? [videoTrack, audioTrack] : [videoTrack]);

      setScreenSharing(true);
      void updateParticipantPresence(lessonId, {
        state: 'in_room',
        audioEnabled: micEnabled,
        videoEnabled: camEnabled,
        screenSharing: true,
      });
    } catch {
      await stopScreenShare();
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await modalRootRef.current?.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // fullscreen blocked by iframe policy
    }
  };

  const openEndLessonModal = () => {
    if (!liveLesson) return;
    const expectedIds = Array.from(
      new Set([liveLesson.studentId, ...(liveLesson.studentIds || [])].filter(Boolean))
    );
    const draft: Record<string, { name: string; status: 'present' | 'absent'; note: string }> = {};
    expectedIds.forEach((sid, idx) => {
      const att = attendanceMap[sid];
      const part = participants.find((p) => p.uid === sid);
      const fallbackName =
        att?.studentName ||
        part?.displayName ||
        (idx === 0 && expectedIds.length === 1 ? liveLesson.studentName : `طالب ${idx + 1}`);
      const autoStatus: 'present' | 'absent' =
        att?.status === 'absent'
          ? 'absent'
          : att?.status === 'present' || att?.status === 'joined' || part?.state === 'in_room'
          ? 'present'
          : 'present';
      draft[sid] = {
        name: fallbackName,
        status: autoStatus,
        note: att?.teacherNote || '',
      };
    });

    setStudentAttendanceDraft(draft);
    setTajweedNote(liveLesson.tajweedNote || '');
    setNextAssignment(liveLesson.nextAssignment || '');
    setEvaluationScore(liveLesson.evaluationScore || 'ممتاز');
    setShowEndDialog(true);
  };

  const handleSubmitEndLesson = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!liveLesson) return;
    setEndingLesson(true);
    try {
      const computedMinutes = Math.max(1, Math.round(elapsedSeconds / 60));
      const entries = Object.entries(studentAttendanceDraft).map(([sid, item]) => ({
        studentId: sid,
        studentName: item.name,
        enrollmentId: sid === liveLesson.studentId ? liveLesson.enrollmentId : undefined,
        status: item.status,
        teacherNote: item.note,
      }));
      await endLiveLesson({
        lessonId: liveLesson.id,
        durationMinutes: computedMinutes,
        attendanceEntries: entries,
        tajweedNote: tajweedNote.trim() || 'تمت الحلقة مع ضبط المخارج وأحكام التلاوة.',
        nextAssignment: nextAssignment.trim() || 'مراجعة المقطع المقرر مع التكرار.',
        evaluationScore,
      });
      setShowEndDialog(false);
      await handleLeaveAndClose();
    } finally {
      setEndingLesson(false);
    }
  };

  // Remote screen streams vs remote camera streams
  const remoteScreenUsers = useMemo(
    () => remoteUsers.filter((u) => String(u.uid).endsWith('__screen') && u.hasVideo),
    [remoteUsers]
  );
  const remoteCameraUsers = useMemo(
    () => remoteUsers.filter((u) => !String(u.uid).endsWith('__screen')),
    [remoteUsers]
  );

  const activeScreenShare =
    screenSharing && screenVideoTrackState
      ? {
          kind: 'local' as const,
          track: screenVideoTrackState,
          ownerName: auth?.name || 'أنت',
        }
      : remoteScreenUsers[0]
      ? {
          kind: 'remote' as const,
          track: remoteScreenUsers[0].videoTrack,
          ownerName:
            participants.find(
              (p) => p.uid === String(remoteScreenUsers[0].uid).replace(/__screen$/, '')
            )?.displayName || 'مشارك',
        }
      : null;

  const waitingStudents = participants.filter(
    (p) => p.role === 'student' && p.state === 'waiting'
  );

  const currentCourseTitle =
    coursesCatalog.find((c) => c.id === liveLesson?.courseId)?.title ?? 'حلقة قرآنية';
  const isGroupLesson =
    liveLesson?.lessonType === 'group' || (liveLesson?.studentIds?.length ?? 0) > 1;
  const activeSurah = QURAN_SURAHS.find((s) => s.number === selectedSurahNum) ?? QURAN_SURAHS[0];

  const netStatus = getNetworkQualityText(networkQuality);
  const usageStats = tokenMeta?.usage || (agoraUsage
    ? {
        monthKey: agoraUsage.monthKey,
        usedMinutes: agoraUsage.usedMinutes,
        monthlyLimitMinutes: agoraUsage.monthlyLimitMinutes,
        freeTierCap: 10000,
        remainingMinutes: Math.max(0, agoraUsage.monthlyLimitMinutes - agoraUsage.usedMinutes),
        alertThresholdPercent: agoraUsage.alertThresholdPercent,
        hardStopEnabled: agoraUsage.hardStopEnabled,
        usagePercent: Math.round(
          (agoraUsage.usedMinutes / Math.max(1, agoraUsage.monthlyLimitMinutes)) * 100
        ),
      }
    : null);

  if (!activeClassroomLesson || !liveLesson || !auth) return null;

  const canStudentEnterNow =
    canControlLesson || liveLesson.status === 'in_progress';

  return (
    <div
      ref={modalRootRef}
      dir="rtl"
      className="fixed inset-0 z-50 bg-[#051B14] text-[#FAF7F0] flex flex-col overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="agora-classroom-heading"
    >
      {/* Top Classroom Header */}
      <header className="px-4 sm:px-6 py-3 bg-[#082E23] border-b border-[#FAF7F0]/10 flex flex-wrap items-center justify-between gap-3 shrink-0">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-[#0D4A38] border border-[#D4B475]/50 flex items-center justify-center text-[#D4B475] shrink-0">
            <Video className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-[#D4B475]">
              <span>أكاديمية اقرأ ورتّل</span>
              <span aria-hidden="true">·</span>
              <span>{currentCourseTitle}</span>
              <span aria-hidden="true">·</span>
              <span>{isGroupLesson ? 'حلقة جماعية' : 'حلقة فردية (1:1)'}</span>
            </div>
            <h2
              id="agora-classroom-heading"
              className="font-display text-lg sm:text-xl font-bold text-[#FAF7F0] truncate"
            >
              {liveLesson.lessonTitle} — {liveLesson.teacherName}
            </h2>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          {/* Status Indicator */}
          <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-[#051B14] border border-[#FAF7F0]/15 text-xs">
            <span
              className={`w-2 h-2 rounded-full ${
                liveLesson.status === 'in_progress'
                  ? 'bg-emerald-400 animate-pulse'
                  : 'bg-[#D4B475]'
              }`}
            />
            <span>
              {phase === 'live'
                ? connState === 'RECONNECTING'
                  ? 'جاري إعادة الاتصال...'
                  : 'بث مباشر متصل'
                : liveLesson.status === 'in_progress'
                ? 'الحصة بدأت'
                : 'بانتظار بدء المعلم'}
            </span>
          </div>

          {phase === 'live' && (
            <>
              <div
                title="جودة الشبكة"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#051B14] border border-[#FAF7F0]/15 text-xs"
              >
                <Wifi
                  className={`w-3.5 h-3.5 ${
                    netStatus.tone === 'good'
                      ? 'text-emerald-400'
                      : netStatus.tone === 'warn'
                      ? 'text-amber-300'
                      : netStatus.tone === 'bad'
                      ? 'text-rose-400'
                      : 'text-[#FAF7F0]/60'
                  }`}
                />
                <span>الشبكة: {netStatus.label}</span>
              </div>

              <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#051B14] border border-[#FAF7F0]/15 text-xs tabular-nums">
                <Clock className="w-3.5 h-3.5 text-[#D4B475]" />
                <span>{formatElapsed(elapsedSeconds)}</span>
              </div>
            </>
          )}

          {usageStats && (
            <div
              title="الاستهلاك الشهري لباقة Agora المجانية (10,000 دقيقة)"
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#0D4A38]/60 border border-[#D4B475]/30 text-xs tabular-nums"
            >
              <ShieldCheck className="w-3.5 h-3.5 text-[#D4B475]" />
              <span>
                الباقة المجانية: {usageStats.usedMinutes} / {usageStats.monthlyLimitMinutes} د
              </span>
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleToggleFullscreen()}
            aria-label={isFullscreen ? 'إنهاء ملء الشاشة' : 'ملء الشاشة'}
            className="p-2 rounded-lg bg-[#051B14] border border-[#FAF7F0]/15 hover:bg-[#0D4A38] cursor-pointer"
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>

          <button
            type="button"
            onClick={() => void handleLeaveAndClose()}
            aria-label="إغلاق الغرفة"
            className="p-2 rounded-lg bg-[#051B14] border border-[#FAF7F0]/15 hover:bg-[#8F2D2D] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col lg:flex-row overflow-hidden min-h-0">
        {/* Stage / Lobby */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 flex flex-col min-h-0">
          {classroomError && (
            <div className="mb-4 p-4 rounded-xl bg-[#401818] border border-rose-400/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-sm">
              <div className="flex items-start gap-2.5">
                <AlertTriangle className="w-5 h-5 text-amber-300 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold text-[#FAF7F0]">{classroomError.message}</p>
                  {classroomError.code === 'AGORA_NOT_CONFIGURED' && (
                    <p className="text-xs text-[#FAF7F0]/80">
                      ملاحظة للمشرف: يتطلب البث عبر Agora إضافة AGORA_APP_ID و AGORA_APP_CERTIFICATE في أسرار البيئة على الخادم، ضمن باقة 10,000 دقيقة شهرية مجانية.
                    </p>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setClassroomError(null)}
                className="px-3 py-1.5 rounded-lg bg-[#FAF7F0]/10 text-xs hover:bg-[#FAF7F0]/20 shrink-0 cursor-pointer"
              >
                إغلاق التنبيه
              </button>
            </div>
          )}

          {phase !== 'live' ? (
            /* Pre-Join Lobby & Waiting Room */
            <div className="max-w-5xl w-full mx-auto my-auto grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {/* Camera & Mic Preview */}
              <div className="lg:col-span-7 space-y-4">
                <div className="aspect-video w-full">
                  <AgoraVideoTile
                    track={localVideoTrackState}
                    displayName={auth.name}
                    roleLabel={isTeacher ? 'المعلم' : isAdmin ? 'مشرف' : 'طالب'}
                    audioEnabled={micEnabled}
                    videoEnabled={camEnabled}
                    isLocal
                    isTeacher={isTeacher}
                  />
                </div>

                {/* Audio Meter & Controls */}
                <div className="p-4 rounded-2xl bg-[#082E23] border border-[#FAF7F0]/10 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void handleToggleMic()}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer ${
                          micEnabled
                            ? 'bg-[#0D4A38] text-[#FAF7F0] border border-[#D4B475]/40'
                            : 'bg-[#8F2D2D] text-[#FAF7F0]'
                        }`}
                      >
                        {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
                        <span>{micEnabled ? 'الميكروفون يعمل' : 'الميكروفون مكتوم'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => void handleToggleCam()}
                        className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer ${
                          camEnabled
                            ? 'bg-[#0D4A38] text-[#FAF7F0] border border-[#D4B475]/40'
                            : 'bg-[#8F2D2D] text-[#FAF7F0]'
                        }`}
                      >
                        {camEnabled ? (
                          <Video className="w-4 h-4" />
                        ) : (
                          <VideoOff className="w-4 h-4" />
                        )}
                        <span>{camEnabled ? 'الكاميرا تعمل' : 'الكاميرا مغلقة'}</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2 text-xs text-[#FAF7F0]/80 min-w-[140px]">
                      <Volume2 className="w-4 h-4 text-[#D4B475] shrink-0" />
                      <div className="flex-1 h-2 bg-[#051B14] rounded-full overflow-hidden">
                        <div
                          className="h-full bg-[#D4B475] transition-all duration-150"
                          style={{ width: `${micVolume}%` }}
                        />
                      </div>
                    </div>
                  </div>

                  {deviceError && (
                    <p className="text-xs text-amber-300 leading-5">{deviceError}</p>
                  )}

                  {(cameras.length > 0 || microphones.length > 0) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-[#FAF7F0]/10">
                      {microphones.length > 0 && (
                        <div>
                          <label className="block text-[11px] text-[#D4B475] mb-1">
                            اختيار الميكروفون
                          </label>
                          <select
                            value={selectedMicId}
                            onChange={(e) => void handleSwitchMic(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#051B14] border border-[#FAF7F0]/15 text-xs text-[#FAF7F0]"
                          >
                            {microphones.map((m, i) => (
                              <option key={m.deviceId || i} value={m.deviceId}>
                                {m.label || `ميكروفون ${i + 1}`}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                      {cameras.length > 0 && (
                        <div>
                          <label className="block text-[11px] text-[#D4B475] mb-1">
                            اختيار الكاميرا
                          </label>
                          <select
                            value={selectedCameraId}
                            onChange={(e) => void handleSwitchCamera(e.target.value)}
                            className="w-full px-3 py-2 rounded-lg bg-[#051B14] border border-[#FAF7F0]/15 text-xs text-[#FAF7F0]"
                          >
                            {cameras.map((c, i) => (
                              <option key={c.deviceId || i} value={c.deviceId}>
                                {c.label || `كاميرا ${i + 1}`}
                              </option>
                            ))}
                          </select>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Waiting Room Status & Join Action */}
              <div className="lg:col-span-5 bg-[#FAF7F0] text-[#18201C] rounded-2xl border border-[#E2D9C5] p-6 space-y-5">
                <div className="space-y-1 border-b border-[#E2D9C5] pb-4">
                  <p className="text-xs font-semibold text-[#B88E44]">
                    {canControlLesson ? 'إدارة بدء الحلقة المباشرة' : 'غرفة الانتظار قبل الدرس'}
                  </p>
                  <h3 className="font-display text-2xl font-bold text-[#0D4A38]">
                    {liveLesson.lessonTitle}
                  </h3>
                  <p className="text-xs text-[#4B5851]">
                    المعلم: {liveLesson.teacherName} · {liveLesson.dateLabel} · {liveLesson.timeLabel}
                  </p>
                </div>

                {!canStudentEnterNow ? (
                  <div className="p-4 rounded-xl bg-[#F3EDE0] border border-[#E2D9C5] space-y-2">
                    <div className="flex items-center gap-2 text-sm font-bold text-[#0D4A38]">
                      <RefreshCw className="w-4 h-4 animate-spin text-[#B88E44]" />
                      <span>أنت الآن في غرفة الانتظار الآمنة</span>
                    </div>
                    <p className="text-xs text-[#4B5851] leading-6">
                      سيُفتح البث المباشر تلقائياً فور دخول المعلم ({liveLesson.teacherName}) وبدء الحصة، ولا يتم احتساب أي دقائق قبل الانضمام الفعلي.
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-xl bg-[#EEF5F1] border border-[#0D4A38]/25 space-y-1">
                    <p className="text-sm font-bold text-[#0D4A38]">
                      {canControlLesson
                        ? liveLesson.status === 'in_progress'
                          ? 'الحلقة مفتوحة الآن — يمكنك الانضمام فوراً'
                          : 'أنت جاهز لبدء الحلقة وفتح غرفة الانتظار للطلاب'
                        : 'الحصة بدأت الآن — يمكنك الدخول مباشرة'}
                    </p>
                    <p className="text-xs text-[#4B5851]">
                      البث مشفّر برمز مؤقت من الخادم ولا يُشارك خارج طلاب هذه الحلقة.
                    </p>
                  </div>
                )}

                {!canControlLesson && (
                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[#0D4A38]">آداب وضوابط التلاوة المباشرة:</p>
                    <div className="space-y-2">
                      {LESSON_ETIQUETTE.map((item, idx) => (
                        <label
                          key={idx}
                          className="flex items-start gap-2.5 p-2.5 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs cursor-pointer"
                        >
                          <input
                            type="checkbox"
                            checked={checklist[idx] ?? false}
                            onChange={() =>
                              setChecklist((prev) => prev.map((v, i) => (i === idx ? !v : v)))
                            }
                            className="mt-0.5 accent-[#0D4A38]"
                          />
                          <span>{item}</span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

                {canControlLesson && waitingStudents.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-[#FFFDF9] border border-[#E2D9C5] space-y-2">
                    <p className="text-xs font-bold text-[#0D4A38]">
                      طلاب ينتظرون الآن ({waitingStudents.length}):
                    </p>
                    {waitingStudents.map((ws) => (
                      <div
                        key={ws.uid}
                        className="flex items-center justify-between text-xs py-1 border-b border-[#E2D9C5]/60 last:border-0"
                      >
                        <span className="font-medium">{ws.displayName}</span>
                        <span className="text-[#B88E44]">في الانتظار</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="flex flex-col gap-2.5 pt-2">
                  <button
                    type="button"
                    disabled={phase === 'joining' || !canStudentEnterNow}
                    onClick={() => void joinAgoraChannel()}
                    className="w-full py-3 px-5 rounded-xl bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold hover:bg-[#083628] disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    <Play className="w-4 h-4" />
                    <span>
                      {phase === 'joining'
                        ? 'جاري تأمين التصريح والاتصال...'
                        : canControlLesson
                        ? liveLesson.status === 'in_progress'
                          ? 'دخول الحلقة المباشرة'
                          : 'بدء الحصة المباشرة الآن'
                        : canStudentEnterNow
                        ? 'دخول غرفة الحصة الآن'
                        : 'بانتظار بدء المعلم للحصة'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleLeaveAndClose()}
                    className="w-full py-2.5 px-4 rounded-xl border border-[#E2D9C5] text-xs font-medium text-[#4B5851] hover:bg-[#F3EDE0] cursor-pointer"
                  >
                    العودة إلى لوحة التحكم
                  </button>
                </div>
              </div>
            </div>
          ) : (
            /* Live Video Classroom Stage */
            <div className="flex-1 flex flex-col gap-4 min-h-0">
              {activeScreenShare ? (
                <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 gap-4 min-h-0">
                  <div className="lg:col-span-9 min-h-[300px]">
                    <AgoraVideoTile
                      track={activeScreenShare.track}
                      displayName={activeScreenShare.ownerName}
                      roleLabel="مشاركة الشاشة"
                      audioEnabled
                      videoEnabled
                      isLocal={activeScreenShare.kind === 'local'}
                      isScreenShare
                    />
                  </div>
                  <div className="lg:col-span-3 flex lg:flex-col gap-3 overflow-auto">
                    <AgoraVideoTile
                      track={localVideoTrackState}
                      displayName={auth.name}
                      roleLabel={isTeacher ? 'المعلم' : isAdmin ? 'مشرف' : 'طالب'}
                      audioEnabled={micEnabled}
                      videoEnabled={camEnabled}
                      isLocal
                      isTeacher={isTeacher}
                      compact
                    />
                    {remoteCameraUsers.map((ru) => {
                      const uidStr = String(ru.uid);
                      const part = participants.find((p) => p.uid === uidStr);
                      const ruTeacher = uidStr === liveLesson.teacherId || part?.role === 'teacher';
                      return (
                        <AgoraVideoTile
                          key={uidStr}
                          track={ru.videoTrack}
                          displayName={
                            part?.displayName ||
                            (ruTeacher ? liveLesson.teacherName : liveLesson.studentName)
                          }
                          roleLabel={ruTeacher ? 'المعلم' : 'طالب'}
                          audioEnabled={ru.hasAudio}
                          videoEnabled={ru.hasVideo}
                          isTeacher={ruTeacher}
                          compact
                        />
                      );
                    })}
                  </div>
                </div>
              ) : (
                <div
                  className={`flex-1 grid gap-4 min-h-0 ${
                    remoteCameraUsers.length === 0
                      ? 'grid-cols-1 max-w-4xl w-full mx-auto'
                      : remoteCameraUsers.length === 1
                      ? 'grid-cols-1 md:grid-cols-2'
                      : 'grid-cols-1 sm:grid-cols-2 xl:grid-cols-3'
                  }`}
                >
                  {/* Remote participants first (Teacher spotlighted for student) */}
                  {remoteCameraUsers.map((ru) => {
                    const uidStr = String(ru.uid);
                    const part = participants.find((p) => p.uid === uidStr);
                    const ruTeacher = uidStr === liveLesson.teacherId || part?.role === 'teacher';
                    return (
                      <AgoraVideoTile
                        key={uidStr}
                        track={ru.videoTrack}
                        displayName={
                          part?.displayName ||
                          (ruTeacher ? liveLesson.teacherName : liveLesson.studentName)
                        }
                        roleLabel={ruTeacher ? 'المعلم' : 'طالب'}
                        audioEnabled={ru.hasAudio}
                        videoEnabled={ru.hasVideo}
                        isTeacher={ruTeacher}
                      />
                    );
                  })}

                  {/* Local Participant Tile */}
                  <AgoraVideoTile
                    track={localVideoTrackState}
                    displayName={auth.name}
                    roleLabel={isTeacher ? 'المعلم' : isAdmin ? 'مشرف' : 'طالب'}
                    audioEnabled={micEnabled}
                    videoEnabled={camEnabled}
                    isLocal
                    isTeacher={isTeacher}
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Toggleable Side Drawer: Participants/Attendance, Quick Quran, Teacher Draft Notes */}
        {sidePanel !== 'none' && (
          <aside className="w-full lg:w-[360px] bg-[#FAF7F0] text-[#18201C] border-t lg:border-t-0 lg:border-r border-[#E2D9C5] flex flex-col max-h-[45vh] lg:max-h-none shrink-0">
            <div className="px-4 py-3 border-b border-[#E2D9C5] flex items-center justify-between bg-[#F3EDE0]">
              <h3 className="font-bold text-sm text-[#0D4A38]">
                {sidePanel === 'participants'
                  ? 'المشاركون وغرفة الانتظار والحضور'
                  : sidePanel === 'quran'
                  ? 'المصحف داخل الحلقة'
                  : 'ملاحظات وواجب الحصة'}
              </h3>
              <button
                type="button"
                onClick={() => setSidePanel('none')}
                className="p-1 rounded hover:bg-[#E2D9C5] cursor-pointer"
                aria-label="إغلاق اللوحة الجانبية"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-4">
              {sidePanel === 'participants' && (
                <>
                  {canControlLesson && waitingStudents.length > 0 && (
                    <div className="p-3.5 rounded-xl bg-[#F3EDE0] border border-[#B88E44]/40 space-y-2.5">
                      <p className="text-xs font-bold text-[#0D4A38]">
                        بانتظار السماح بالدخول ({waitingStudents.length})
                      </p>
                      {waitingStudents.map((ws) => (
                        <div
                          key={ws.uid}
                          className="flex items-center justify-between gap-2 bg-[#FFFDF9] p-2 rounded-lg border border-[#E2D9C5]"
                        >
                          <span className="text-xs font-semibold truncate">{ws.displayName}</span>
                          <button
                            type="button"
                            onClick={() => void admitWaitingStudent(liveLesson.id, ws.uid)}
                            className="px-2.5 py-1 rounded bg-[#0D4A38] text-[#FAF7F0] text-[11px] font-medium hover:bg-[#083628] cursor-pointer shrink-0"
                          >
                            سماح بالدخول
                          </button>
                        </div>
                      ))}
                    </div>
                  )}

                  <div className="space-y-2">
                    <p className="text-xs font-bold text-[#4B5851]">
                      الحضور المسجلون في الغرفة ({participants.filter((p) => p.state !== 'left').length})
                    </p>
                    {participants.length === 0 ? (
                      <p className="text-xs text-[#4B5851]">لا يوجد مشاركون مسجلون بعد.</p>
                    ) : (
                      participants.map((p) => {
                        const att = attendanceMap[p.uid];
                        return (
                          <div
                            key={p.uid}
                            className="p-3 rounded-xl bg-[#FFFDF9] border border-[#E2D9C5] space-y-2"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-[#18201C] truncate">
                                  {p.displayName}
                                </p>
                                <p className="text-[11px] text-[#4B5851]">
                                  {p.role === 'teacher'
                                    ? 'معلم'
                                    : p.role === 'super_admin'
                                    ? 'المدير العام'
                                    : p.role === 'admin'
                                    ? 'مدير'
                                    : 'طالب'}{' '}
                                  ·{' '}
                                  {p.state === 'in_room'
                                    ? 'داخل الغرفة'
                                    : p.state === 'waiting'
                                    ? 'غرفة الانتظار'
                                    : 'غادر'}
                                </p>
                              </div>
                              <div className="flex items-center gap-1 text-[#0D4A38]">
                                {p.audioEnabled ? (
                                  <Mic className="w-3.5 h-3.5" />
                                ) : (
                                  <MicOff className="w-3.5 h-3.5 text-[#8F2D2D]" />
                                )}
                                {p.videoEnabled ? (
                                  <Video className="w-3.5 h-3.5" />
                                ) : (
                                  <VideoOff className="w-3.5 h-3.5 text-[#8F2D2D]" />
                                )}
                              </div>
                            </div>

                            {canControlLesson && p.role === 'student' && (
                              <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#E2D9C5]/70">
                                <span className="text-[11px] text-[#4B5851]">
                                  التوثيق:{' '}
                                  <strong className="text-[#0D4A38]">
                                    {att?.status === 'present'
                                      ? 'حاضر'
                                      : att?.status === 'absent'
                                      ? 'غائب'
                                      : 'ملتحق'}
                                  </strong>
                                </span>
                                <div className="flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void markStudentAttendance(liveLesson.id, {
                                        studentId: p.uid,
                                        studentName: p.displayName,
                                        enrollmentId:
                                          p.uid === liveLesson.studentId
                                            ? liveLesson.enrollmentId
                                            : undefined,
                                        status: 'present',
                                        durationMinutes: Math.max(1, Math.round(elapsedSeconds / 60)),
                                      })
                                    }
                                    className="px-2 py-1 rounded bg-[#0D4A38] text-[#FAF7F0] text-[11px] cursor-pointer"
                                  >
                                    حاضر
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void markStudentAttendance(liveLesson.id, {
                                        studentId: p.uid,
                                        studentName: p.displayName,
                                        enrollmentId:
                                          p.uid === liveLesson.studentId
                                            ? liveLesson.enrollmentId
                                            : undefined,
                                        status: 'absent',
                                        durationMinutes: 0,
                                      })
                                    }
                                    className="px-2 py-1 rounded border border-[#E2D9C5] text-[#8F2D2D] text-[11px] cursor-pointer"
                                  >
                                    غائب
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })
                    )}
                  </div>
                </>
              )}

              {sidePanel === 'quran' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-medium text-[#4B5851] mb-1">
                      اختر السورة للقراءة والتصحيح
                    </label>
                    <select
                      value={selectedSurahNum}
                      onChange={(e) => setSelectedSurahNum(Number(e.target.value))}
                      className="w-full px-3 py-2 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-sm font-semibold text-[#0D4A38]"
                    >
                      {QURAN_SURAHS.map((s) => (
                        <option key={s.number} value={s.number}>
                          {s.name} ({s.ayahCount} آيات)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="space-y-2.5">
                    {activeSurah.ayahs.map((ayah) => (
                      <div
                        key={ayah.number}
                        className="p-3 rounded-xl bg-[#FFFDF9] border border-[#E2D9C5] space-y-1.5"
                      >
                        <p className="font-quran text-lg leading-9 text-[#18201C]">
                          {ayah.text}{' '}
                          <span className="text-xs text-[#B88E44] font-sans tabular-nums">
                            ﴿{ayah.number}﴾
                          </span>
                        </p>
                        {ayah.tajweedHints?.map((h, i) => (
                          <p key={i} className="text-[11px] text-[#0D4A38]">
                            <strong>{h.rule}:</strong> {h.detail}
                          </p>
                        ))}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {sidePanel === 'notes' && canControlLesson && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#18201C] mb-1">
                      ملاحظات التلاوة والتجويد (تُحفظ عند إنهاء الحصة)
                    </label>
                    <textarea
                      rows={4}
                      value={tajweedNote}
                      onChange={(e) => setTajweedNote(e.target.value)}
                      placeholder="دوّن ملاحظات المخارج، الغنة، المدود، وما تم إنجازه..."
                      className="w-full px-3 py-2 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#18201C] mb-1">
                      الواجب والورد القادم
                    </label>
                    <input
                      type="text"
                      value={nextAssignment}
                      onChange={(e) => setNextAssignment(e.target.value)}
                      placeholder="مثال: مراجعة سورة الشرح ٥ مرات"
                      className="w-full px-3 py-2 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#18201C] mb-1">
                      التقييم العام
                    </label>
                    <select
                      value={evaluationScore}
                      onChange={(e) => setEvaluationScore(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg bg-[#FFFDF9] border border-[#E2D9C5] text-xs"
                    >
                      <option value="ممتاز">ممتاز</option>
                      <option value="جيد جداً">جيد جداً</option>
                      <option value="جيد">جيد</option>
                      <option value="يحتاج مراجعة">يحتاج مراجعة</option>
                    </select>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Bottom Classroom Control Bar */}
      <footer className="px-4 sm:px-6 py-3 bg-[#082E23] border-t border-[#FAF7F0]/10 flex flex-wrap items-center justify-center sm:justify-between gap-3 shrink-0">
        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() => void handleToggleMic()}
            className={`min-h-[44px] px-4 rounded-xl inline-flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              micEnabled
                ? 'bg-[#0D4A38] text-[#FAF7F0] hover:bg-[#13614A]'
                : 'bg-[#8F2D2D] text-[#FAF7F0] hover:bg-[#742222]'
            }`}
          >
            {micEnabled ? <Mic className="w-4 h-4" /> : <MicOff className="w-4 h-4" />}
            <span>{micEnabled ? 'كتم الصوت' : 'فتح الصوت'}</span>
          </button>

          <button
            type="button"
            onClick={() => void handleToggleCam()}
            className={`min-h-[44px] px-4 rounded-xl inline-flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              camEnabled
                ? 'bg-[#0D4A38] text-[#FAF7F0] hover:bg-[#13614A]'
                : 'bg-[#8F2D2D] text-[#FAF7F0] hover:bg-[#742222]'
            }`}
          >
            {camEnabled ? <Video className="w-4 h-4" /> : <VideoOff className="w-4 h-4" />}
            <span>{camEnabled ? 'إغلاق الكاميرا' : 'تشغيل الكاميرا'}</span>
          </button>

          {phase === 'live' && (
            <button
              type="button"
              onClick={() => void handleToggleScreenShare()}
              className={`min-h-[44px] px-4 rounded-xl inline-flex items-center gap-2 text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
                screenSharing
                  ? 'bg-[#B88E44] text-[#051B14]'
                  : 'bg-[#051B14] border border-[#FAF7F0]/15 text-[#FAF7F0] hover:bg-[#0D4A38]'
              }`}
            >
              <MonitorUp className="w-4 h-4" />
              <span>{screenSharing ? 'إيقاف المشاركة' : 'مشاركة الشاشة'}</span>
            </button>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-center gap-2">
          <button
            type="button"
            onClick={() =>
              setSidePanel((prev) => (prev === 'participants' ? 'none' : 'participants'))
            }
            className={`min-h-[44px] px-3.5 rounded-xl inline-flex items-center gap-2 text-xs font-medium cursor-pointer ${
              sidePanel === 'participants'
                ? 'bg-[#D4B475] text-[#051B14]'
                : 'bg-[#051B14] border border-[#FAF7F0]/15 text-[#FAF7F0]'
            }`}
          >
            <Users className="w-4 h-4" />
            <span>المشاركون ({participants.filter((p) => p.state !== 'left').length})</span>
            {canControlLesson && waitingStudents.length > 0 && (
              <span className="px-1.5 py-0.5 rounded-full bg-[#B88E44] text-[#051B14] text-[10px] font-bold">
                {waitingStudents.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setSidePanel((prev) => (prev === 'quran' ? 'none' : 'quran'))}
            className={`min-h-[44px] px-3.5 rounded-xl inline-flex items-center gap-2 text-xs font-medium cursor-pointer ${
              sidePanel === 'quran'
                ? 'bg-[#D4B475] text-[#051B14]'
                : 'bg-[#051B14] border border-[#FAF7F0]/15 text-[#FAF7F0]'
            }`}
          >
            <BookOpen className="w-4 h-4" />
            <span>المصحف</span>
          </button>

          {canControlLesson && (
            <button
              type="button"
              onClick={() => setSidePanel((prev) => (prev === 'notes' ? 'none' : 'notes'))}
              className={`min-h-[44px] px-3.5 rounded-xl inline-flex items-center gap-2 text-xs font-medium cursor-pointer ${
                sidePanel === 'notes'
                  ? 'bg-[#D4B475] text-[#051B14]'
                  : 'bg-[#051B14] border border-[#FAF7F0]/15 text-[#FAF7F0]'
              }`}
            >
              <UserCheck className="w-4 h-4" />
              <span>ملاحظات الحصة</span>
            </button>
          )}

          {canControlLesson ? (
            <button
              type="button"
              onClick={openEndLessonModal}
              className="min-h-[44px] px-4 rounded-xl bg-[#8F2D2D] hover:bg-[#742222] text-[#FAF7F0] inline-flex items-center gap-2 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <CheckCircle2 className="w-4 h-4" />
              <span>إنهاء الحصة وتوثيق الحضور</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void handleLeaveAndClose()}
              className="min-h-[44px] px-4 rounded-xl bg-[#8F2D2D] hover:bg-[#742222] text-[#FAF7F0] inline-flex items-center gap-2 text-xs sm:text-sm font-semibold cursor-pointer"
            >
              <PhoneOff className="w-4 h-4" />
              <span>مغادرة الحصة</span>
            </button>
          )}
        </div>
      </footer>

      {/* Teacher End-Lesson & Attendance Documentation Dialog */}
      {showEndDialog && (
        <div
          className="fixed inset-0 z-60 bg-[#051B14]/80 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleSubmitEndLesson}
            className="w-full max-w-xl bg-[#FAF7F0] text-[#18201C] border border-[#E2D9C5] rounded-2xl shadow-2xl overflow-hidden max-h-[90vh] flex flex-col"
          >
            <div className="px-6 py-4 bg-[#0D4A38] text-[#FAF7F0] flex items-center justify-between">
              <div>
                <p className="text-xs text-[#D4B475]">إغلاق وتوثيق الحصة في Firestore</p>
                <h3 className="font-display text-xl font-bold">{liveLesson.lessonTitle}</h3>
              </div>
              <button
                type="button"
                onClick={() => setShowEndDialog(false)}
                className="p-1.5 rounded-lg hover:bg-[#083628] cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="p-6 space-y-4 overflow-y-auto">
              <div className="space-y-2">
                <p className="text-xs font-bold text-[#0D4A38]">
                  سجل حضور الطلاب (مدة البث الحالية: {Math.max(1, Math.round(elapsedSeconds / 60))} دقيقة):
                </p>
                {Object.entries(studentAttendanceDraft).map(([sid, item]) => (
                  <div
                    key={sid}
                    className="p-3 rounded-xl bg-[#FFFDF9] border border-[#E2D9C5] flex flex-wrap items-center justify-between gap-2"
                  >
                    <span className="text-sm font-semibold">{item.name}</span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setStudentAttendanceDraft((prev) => ({
                            ...prev,
                            [sid]: { ...prev[sid], status: 'present' },
                          }))
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1 cursor-pointer ${
                          item.status === 'present'
                            ? 'bg-[#0D4A38] text-[#FAF7F0]'
                            : 'bg-[#FAF7F0] border border-[#E2D9C5] text-[#4B5851]'
                        }`}
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>حاضر</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setStudentAttendanceDraft((prev) => ({
                            ...prev,
                            [sid]: { ...prev[sid], status: 'absent' },
                          }))
                        }
                        className={`px-3 py-1.5 rounded-lg text-xs font-medium cursor-pointer ${
                          item.status === 'absent'
                            ? 'bg-[#8F2D2D] text-[#FAF7F0]'
                            : 'bg-[#FAF7F0] border border-[#E2D9C5] text-[#4B5851]'
                        }`}
                      >
                        غائب
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#18201C] mb-1">
                  التقييم العام للحصة
                </label>
                <select
                  value={evaluationScore}
                  onChange={(e) => setEvaluationScore(e.target.value)}
                  className="w-full px-3.5 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                >
                  <option value="ممتاز">ممتاز</option>
                  <option value="جيد جداً">جيد جداً</option>
                  <option value="جيد">جيد</option>
                  <option value="يحتاج مراجعة">يحتاج مراجعة</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#18201C] mb-1">
                  ملاحظات المعلم بعد الحصة (التجويد والمخارج)
                </label>
                <textarea
                  rows={3}
                  required
                  value={tajweedNote}
                  onChange={(e) => setTajweedNote(e.target.value)}
                  placeholder="صف أداء الطالب والتصحيحات المطلوبة..."
                  className="w-full px-3.5 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#18201C] mb-1">
                  الواجب والورد القادم
                </label>
                <input
                  type="text"
                  required
                  value={nextAssignment}
                  onChange={(e) => setNextAssignment(e.target.value)}
                  placeholder="المقرر حفظه أو مراجعته للحصة القادمة"
                  className="w-full px-3.5 py-2 bg-[#FFFDF9] border border-[#E2D9C5] rounded-lg text-sm"
                />
              </div>
            </div>

            <div className="px-6 py-4 bg-[#F3EDE0] border-t border-[#E2D9C5] flex items-center justify-end gap-3">
              <button
                type="button"
                onClick={() => setShowEndDialog(false)}
                className="px-4 py-2 text-sm text-[#4B5851] cursor-pointer"
              >
                متابعة الحصة
              </button>
              <button
                type="submit"
                disabled={endingLesson}
                className="px-5 py-2.5 bg-[#0D4A38] text-[#FAF7F0] text-sm font-semibold rounded-xl hover:bg-[#083628] disabled:opacity-50 cursor-pointer"
              >
                {endingLesson ? 'جاري التوثيق والإنهاء...' : 'تأكيد إنهاء الحصة'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
