import { describe, expect, it, vi } from 'vitest';
import { PostProcessor } from '../../src/main/pipeline/PostProcessor';
import type { KeyMoment, TranscriptAnalyzer } from '../../src/main/pipeline/TranscriptAnalyzer';
import type { FrameExtractor } from '../../src/main/pipeline/FrameExtractor';

describe('PostProcessor annotation-only frames', () => {
  it('extracts an annotated video frame even when no transcript is available', async () => {
    const hint: KeyMoment = {
      timestamp: 3.15,
      reason: 'Annotation completed: circle',
      confidence: 1,
    };
    const analyzer = {
      analyze: vi.fn(() => [hint]),
    } as unknown as TranscriptAnalyzer;
    const extractor = {
      extract: vi.fn(() => Promise.resolve({
        ffmpegAvailable: true,
        frames: [{ path: '/tmp/frames/frame-001.png', timestamp: 3.15, success: true }],
      })),
    } as unknown as FrameExtractor;
    const processor = new PostProcessor(analyzer, extractor);

    const result = await processor.process({
      videoPath: '/tmp/recording.webm',
      audioPath: '',
      sessionDir: '/tmp/report',
      aiMomentHints: [hint],
    });

    expect(analyzer.analyze).toHaveBeenCalledWith([], [hint]);
    expect(extractor.extract).toHaveBeenCalledWith({
      videoPath: '/tmp/recording.webm',
      timestamps: [3.15],
      outputDir: '/tmp/report',
    });
    expect(result.extractedFrames).toEqual([{
      path: '/tmp/frames/frame-001.png',
      timestamp: 3.15,
      reason: 'Annotation completed: circle',
      transcriptSegment: undefined,
    }]);
  });

  it('preserves separate marked issue identities into fallback extracted frames', async () => {
    const hints: KeyMoment[] = [
      {
        timestamp: 3.1,
        reason: 'Marked issue MX-001',
        confidence: 1,
        markedIssueId: 'marked-issue-001',
      },
      {
        timestamp: 3.15,
        reason: 'Marked issue MX-002',
        confidence: 1,
        markedIssueId: 'marked-issue-002',
      },
    ];
    const analyzer = { analyze: vi.fn(() => hints) } as unknown as TranscriptAnalyzer;
    const extractor = {
      extract: vi.fn(() => Promise.resolve({
        ffmpegAvailable: true,
        frames: hints.map((hint, index) => ({
          path: `/tmp/frames/marked-issue-00${index + 1}.png`,
          timestamp: hint.timestamp,
          success: true,
          markedIssueId: hint.markedIssueId,
        })),
      })),
    } as unknown as FrameExtractor;
    const processor = new PostProcessor(analyzer, extractor);

    const result = await processor.process({
      videoPath: '/tmp/recording.webm',
      audioPath: '',
      sessionDir: '/tmp/report',
      aiMomentHints: hints,
    });

    expect(extractor.extract).toHaveBeenCalledWith({
      videoPath: '/tmp/recording.webm',
      timestamps: [3.1, 3.15],
      moments: hints,
      outputDir: '/tmp/report',
    });
    expect(result.extractedFrames.map((frame) => frame.markedIssueId)).toEqual([
      'marked-issue-001',
      'marked-issue-002',
    ]);
  });
});

it('does not sample periodic frames when screenshots are already saved', async () => {
  const analyzer = { analyze: vi.fn() };
  const extractor = { extract: vi.fn() };
  const processor = new PostProcessor(analyzer as unknown as TranscriptAnalyzer, extractor as unknown as FrameExtractor);
  const result = await processor.process({
    videoPath: '/tmp/recording.webm', audioPath: '', sessionDir: '/tmp/report',
    aiMomentHints: [], transcriptSegments: [{ text: 'test', startTime: 0, endTime: 60, confidence: 1 }],
    recordingCapture: { automatic: false, duration: 60, pause: 1.5, spacing: 0.5, annotated: [] },
  });
  expect(result.extractedFrames).toEqual([]);
  expect(analyzer.analyze).not.toHaveBeenCalled();
  expect(extractor.extract).not.toHaveBeenCalled();
});

it('samples silent video only when opted in and respects manual and annotated moments', async () => {
  const extract = vi.fn().mockResolvedValue({ ffmpegAvailable: true, frames: [] });
  const processor = new PostProcessor(undefined, { extract } as unknown as FrameExtractor);
  const result = await processor.process({
    videoPath: '/tmp/recording.webm', audioPath: '', sessionDir: '/tmp/report',
    aiMomentHints: [{ timestamp: 15.1, reason: 'Manual screenshot', confidence: 1 }],
    recordingCapture: { automatic: true, duration: 60, pause: 1.5, spacing: 0.5, annotated: [30.1] },
  });
  expect(result.transcriptSegments).toEqual([]);
  expect(extract.mock.calls[0][0].timestamps).toEqual([0.35, 15.1, 45, 60]);
});

it('keeps manual captures with automatic screenshots disabled', async () => {
  const extract = vi.fn().mockResolvedValue({ ffmpegAvailable: true, frames: [] });
  const processor = new PostProcessor(undefined, { extract } as unknown as FrameExtractor);
  await processor.process({
    videoPath: '/tmp/recording.webm', audioPath: '', sessionDir: '/tmp/report',
    aiMomentHints: [{ timestamp: 12, reason: 'Manual screenshot', confidence: 1 }],
    recordingCapture: { automatic: false, duration: 60, pause: 1.5, spacing: 0.5, annotated: [] },
  });
  expect(extract.mock.calls[0][0].timestamps).toEqual([12]);
});
