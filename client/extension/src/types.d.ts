type TrackerPlatform =
  | 'LinkedIn'
  | 'JobStreet'
  | 'MyCareersFuture'
  | 'Company Portal'
  | 'Indeed'
  | 'Other'

interface ExtractedJobData {
  company: string | null
  role: string | null
  platform: TrackerPlatform | null
  url: string | null
  deadline: string | null
  jobDescription: string | null
}

interface ExtensionMessage {
  type: string
  payload?: unknown
}

interface OpenTrackerPayload {
  data: ExtractedJobData
}
