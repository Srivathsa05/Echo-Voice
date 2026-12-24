import express from 'express';
import { sessionStore } from '../utils/sessionStore.js';
import { consultationModel } from '../models/consultationModel.js';
import { processingService } from '../services/processingService.js';
import { validate } from '../middleware/validation.js';
import { chatSchema } from '../validators/uploadValidator.js';
import { logger } from '../utils/logger.js';
import { config } from '../config/index.js';
import OpenAI from 'openai';

const router = express.Router();
const openai = new OpenAI({ apiKey: config.openai.apiKey });

// Looks up a consultation in the database first, then in the in-memory session store
async function findConsultation(sessionId) {
  if (process.env.DATABASE_URL) {
    try {
      const record = await consultationModel.getFullConsultation(sessionId);
      if (record?.transcript) {
        return {
          doctorName: record.doctor_name,
          patientName: record.patient_name,
          createdAt: record.created_at,
          specialty: record.specialty,
          transcriptText: record.transcript.cleaned_text || record.transcript.raw_text,
          summary: record.summary || {}
        };
      }
    } catch (dbError) {
      logger.warn('Could not fetch consultation from database:', dbError.message);
    }
  }

  const session = await sessionStore.getSession(sessionId);
  if (!session?.transcript) return null;

  return {
    doctorName: session.doctorName,
    patientName: session.patientName,
    createdAt: session.createdAt,
    specialty: session.specialty || 'General Practice',
    transcriptText: session.transcript.cleanedText || session.transcript.rawText,
    summary: session.summary || {}
  };
}

router.post('/', async (req, res, next) => {
  try {
    const { question, sessionId } = req.body;

    logger.info('Chat request received:', { question, sessionId });

    const consultation = sessionId ? await findConsultation(sessionId) : null;

    if (consultation) {
      const { transcriptText, summary } = consultation;

      const systemPrompt = `You are Echo, a helpful medical assistant. You have access to the following consultation transcript and summary. Use this information to answer the patient's questions accurately.

Consultation Summary:
- Doctor: ${consultation.doctorName}
- Patient: ${consultation.patientName}
- Date: ${consultation.createdAt}
- Specialty: ${consultation.specialty}

Key Findings:
${summary.diagnosis ? '- Diagnosis: ' + JSON.stringify(summary.diagnosis) : ''}
${summary.medications ? '- Medications: ' + JSON.stringify(summary.medications) : ''}
${summary.warnings ? '- Warnings: ' + JSON.stringify(summary.warnings) : ''}

Transcript (last 2000 characters):
${transcriptText.slice(-2000)}

Answer the patient's question based on this consultation. If the information is not available in the consultation, say so and advise them to consult their doctor. Keep answers concise and easy to understand.`;

      const completion = await openai.chat.completions.create({
        model: config.openai.gptModel,
        messages: [
          {
            role: 'system',
            content: systemPrompt
          },
          {
            role: 'user',
            content: question
          }
        ],
        max_tokens: 500,
        temperature: 0.7
      });

      return res.json({
        answer: completion.choices[0].message.content
      });
    }

    // Fallback: No sessionId or consultation not found - use general medical assistant
    const completion = await openai.chat.completions.create({
      model: config.openai.gptModel,
      messages: [
        {
          role: 'system',
          content: 'You are Echo, a helpful medical assistant. Provide clear, accurate medical information in simple terms. Always advise consulting a doctor for serious concerns.'
        },
        {
          role: 'user',
          content: question
        }
      ],
      max_tokens: 500,
      temperature: 0.7
    });

    res.json({
      answer: completion.choices[0].message.content
    });
  } catch (error) {
    logger.error('Chat error:', error);
    
    // If API key is missing or invalid, return mock response
    if (error.message.includes('API') || error.message.includes('401') || error.message.includes('key')) {
      logger.warn('OpenAI API key issue - returning mock response');
      return res.json({
        answer: "I'm in demo mode without API keys right now. Based on your consultation, I'd suggest discussing this with your doctor. This is a temporary limitation - full AI responses will work once API keys are configured."
      });
    }
    
    next(error);
  }
});

router.get('/:sessionId', async (req, res, next) => {
  try {
    const { sessionId } = req.params;

    const session = await sessionStore.getSession(sessionId);

    if (!session) {
      return res.status(404).json({
        error: 'Session not found',
        message: 'No session found with the provided ID'
      });
    }

    res.json({
      sessionId,
      chatHistory: session.chatHistory.map(msg => msg.toJSON())
    });
  } catch (error) {
    logger.error('Get chat history error:', error);
    next(error);
  }
});

export default router;
