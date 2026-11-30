import VideoMeetingPage from '@/features/hig/meeting/VideoMeetingPage'

// 会议访客拿着链接就能进：不设登录守卫，也不套壳（整页就是会议房间）
export default function UiVideoMeetingRoute() {
  return <VideoMeetingPage />
}
