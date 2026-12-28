'use strict';
// English wording, option order, scales, conditional skip rules, and block rankings
// from documents/Pretest_Questionnaire_v2.docx.
// No answer key or scoring rule is embedded in participant-facing code. Score offline.
window.PRETEST_QUESTIONS = Object.freeze({
  version: 'v2',
  // Common 7-point agreement scale (used for all 7-point items except T2-Q4)
  scale: [
    'Strongly disagree',
    'Disagree',
    'Somewhat disagree',
    'Neither agree nor disagree',
    'Somewhat agree',
    'Agree',
    'Strongly agree'
  ],
  // 7-point confidence scale (used exclusively for T2-Q4 Prediction Confidence)
  confidenceScale: [
    'Not at all confident',
    '',
    '',
    '',
    '',
    '',
    'Extremely confident'
  ],
  T1: [
    {
      id: 'T1_Q1',
      field: 'spontaneous_interpretation',
      type: 'text',
      text: 'What, if anything, do you think the robot was communicating through its movement in the video?'
    },
    {
      id: 'T1_Q2',
      field: 'interpretation_accuracy_response',
      otherField: 'interpretation_other_text',
      type: 'choice',
      text: "Which of the following best describes what the robot's movement communicated?",
      options: [
        ['directed_attention', 'The robot directed its attention toward me.'],
        ['noticed_request', 'The robot noticed my request.'],
        ['understood_request', 'The robot understood what I had requested.'],
        ['agreed_request', 'The robot agreed to carry out my request.'],
        ['indicated_next_action', 'The robot indicated what it intended to do next.'],
        ['started_request', 'The robot had started carrying out my request.'],
        ['refused_request', 'The robot refused my request.'],
        ['unrelated', 'The movement was unrelated to my request.'],
        ['other', 'Other (please specify).'],
        ['uncertain', 'I could not tell what it meant.']
      ]
    },
    {
      id: 'T1_Q3',
      field: 'perceived_acknowledgment',
      type: 'likert',
      scaleType: 'agreement',
      text: 'Based on its movement, I felt that the robot had noticed my request.'
    },
    {
      id: 'T1_Q4',
      field: 'perceived_clarity',
      type: 'likert',
      scaleType: 'agreement',
      text: "The meaning of the robot's movement was clear to me."
    },
    {
      id: 'T1_Q5',
      field: 'noticeability',
      type: 'likert',
      scaleType: 'agreement',
      text: "I could easily notice the robot's movement."
    },
    {
      id: 'T1_Q6',
      field: 'perceived_understanding',
      type: 'likert',
      scaleType: 'agreement',
      text: 'Based on its movement, I felt that the robot understood what I had requested.'
    },
    {
      id: 'T1_Q7',
      field: 'need_to_repeat_request',
      type: 'likert',
      scaleType: 'agreement',
      text: "Immediately after seeing the robot's movement, I felt that I needed to repeat my request."
    }
  ],
  T2: [
    {
      id: 'T2_Q1',
      field: 'spontaneous_interpretation',
      type: 'text',
      text: 'What, if anything, do you think the robot was communicating through its final movement in the video?'
    },
    {
      id: 'T2_Q2',
      field: 'action_stage_interpretation',
      otherField: 'action_stage_other_text',
      type: 'choice',
      text: "Based on the robot's final movement, which of the following best describes what the robot was doing?",
      options: [
        ['acknowledging_only', 'It was acknowledging my request without indicating its next action.'],
        ['indicating_preparing', 'It was indicating or preparing for an upcoming action.'],
        ['started_request', 'It had started carrying out my request.'],
        ['completed_request', 'It had already completed my request.'],
        ['unrelated', 'It was doing something unrelated to my request.'],
        ['other', 'Other (please specify).'],
        ['uncertain', 'I could not determine what the robot was doing.']
      ]
    },
    {
      id: 'T2_Q3',
      field: 'action_prediction_response',
      otherField: 'action_prediction_other_text',
      type: 'choice',
      text: 'What do you expect the robot to do next after the video ends?',
      options: [
        ['move_toward', 'Move toward me.'],
        ['move_away', 'Move away from me.'],
        ['remain', 'Remain in its current position.'],
        ['another_direction', 'Move in another direction.'],
        ['other', 'Other (please specify).'],
        ['cannot_predict', 'I cannot predict its next action.']
      ]
    },
    {
      id: 'T2_Q4',
      field: 'prediction_confidence',
      type: 'likert',
      scaleType: 'confidence',
      text: "How confident are you in your prediction of the robot's next action?",
      skipWhen: {
        field: 'action_prediction_response',
        value: 'cannot_predict',
        reason: 'cannot_predict_next_action',
        skippedFlagField: 'prediction_confidence_skipped',
        skipReasonField: 'prediction_confidence_skip_reason',
        rtField: 'prediction_confidence_rt_ms'
      }
    },
    {
      id: 'T2_Q5',
      field: 'perceived_intention_clarity',
      type: 'likert',
      scaleType: 'agreement',
      text: "The robot's final movement made it clear what the robot intended to do next."
    },
    {
      id: 'T2_Q6',
      field: 'noticeability',
      type: 'likert',
      scaleType: 'agreement',
      text: "I could easily notice the robot's final movement."
    },
    {
      id: 'T2_Q7',
      field: 'perceived_action_imminence',
      type: 'likert',
      scaleType: 'agreement',
      text: "After the robot's final movement ended, I expected the robot to begin the requested action shortly."
    }
  ],
  rankings: Object.freeze({
    T1: Object.freeze({
      id: 'T1_R1',
      text: 'Please rank the robot movements from most preferred to least preferred for indicating that the robot has noticed your request.',
      scaleHint: '1st = Most preferred · 5th = Least preferred'
    }),
    T2_Departure: Object.freeze({
      id: 'T2_R1',
      text: "In the situation you just viewed, please rank the robot movements from most preferred to least preferred for communicating the robot's intended upcoming action.",
      scaleHint: '1st = Most preferred · 5th = Least preferred'
    }),
    T2_Approach: Object.freeze({
      id: 'T2_R2',
      text: "In the situation you just viewed, please rank the robot movements from most preferred to least preferred for communicating the robot's intended upcoming action.",
      scaleHint: '1st = Most preferred · 5th = Least preferred'
    })
  })
});
