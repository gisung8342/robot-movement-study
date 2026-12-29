'use strict';
// Participant wording supplied by the research team.
window.PRETEST_MATERIALS = {
  "contact": "For questions about this study, contact the research team through Prolific Messages.",
  "information": {
    "title": "Participant Information Sheet",
    "studyTitle": "Understanding Human Interpretation of Household Robot Movements",
    "sections": [
      {
        "heading": "1. Study Purpose",
        "body": [
          "This study investigates how people understand and interpret household robot movements. Your responses will help improve communication between humans and robots."
        ]
      },
      {
        "heading": "2. Eligibility",
        "body": [
          "You must:",
          [
            "Be at least 19 years old and understand English.",
            "Use a desktop or laptop computer with working audio.",
            "Be able to see and hear the study materials.",
            "Have not participated in another stage of this research.",
            "Have no direct supervisory, educational, employment, evaluation, or command relationship with the research team."
          ],
          "Do not participate if you have epilepsy, photosensitive seizures, severe intolerance to visual stimuli, or any condition that makes participation unsafe, or if alcohol or medication may impair safe participation."
        ]
      },
      {
        "heading": "3. Study Procedure",
        "body": [
          [
            "Duration: Approximately 34 minutes.",
            "Watch 15 short robot videos across three blocks.",
            "You may replay each video before choosing to continue to its seven questions on one page.",
            "Rank five robot movements at the end of each block."
          ],
          "No physical robot, VR headset, or spoken response is required."
        ]
      },
      {
        "heading": "4. Risks and Benefits",
        "body": [
          "You may experience mild eye strain, fatigue, audio discomfort, or frustration. Online data collection also carries a potential privacy risk.",
          "Adjust your screen brightness and volume to a comfortable level. You may take a break or stop at any time. Seek medical advice if discomfort persists.",
          "There is no direct personal benefit, but your responses may help improve future household robots."
        ]
      },
      {
        "heading": "5. Compensation",
        "body": [
          "You will receive the reward specified in the Prolific study listing upon completion.",
          "Compensation for early withdrawal or technical interruptions will follow the approved research protocol and applicable Prolific policies."
        ]
      },
      {
        "heading": "6. Voluntary Participation",
        "body": [
          "Participation is voluntary. You may decline or stop at any time without giving a reason or facing a penalty for withdrawing.",
          "To request deletion of your research data, contact the research team through Prolific Messages with your Prolific ID. Data that have already been irreversibly anonymized or aggregated, and records subject to mandatory retention, may not be removable."
        ]
      },
      {
        "heading": "7. Data Collection and Privacy",
        "body": [
          "We collect your Prolific ID, research ID, consent record, demographic information, robot experience, questionnaire responses, rankings, response times, video and button interactions, condition order, browser/device information, and window-focus records.",
          "We do not collect your name, personal contact details, webcam recordings, microphone recordings, or eye-tracking data.",
          "Research data are coded and stored securely using jsPsych, DataPipe, and access-restricted Google Drive storage. Participant ID linkage information is managed separately.",
          "Only authorized researchers and institutional oversight personnel may access relevant records. Research records are retained for three years after the research project ends and then securely destroyed. Published results will not identify individual participants."
        ]
      }
    ]
  },
  "consent": {
    "title": "Informed Consent Form",
    "intro": "Please confirm the following statements before participating.",
    "statements": [
      "I am at least 19 years old and meet the eligibility requirements.",
      "I have read and understood the Participant Information Sheet.",
      "I understand the study procedures, duration, risks, and benefits.",
      "I understand that participation is voluntary and that I may withdraw at any time.",
      "I understand how my research data will be collected, used, stored, and deleted.",
      "I understand the compensation arrangements.",
      "I understand that research findings may be published without identifying me.",
      "I voluntarily agree to participate and consent to the collection and use of my research data as described."
    ],
    "confirmation": "By selecting “I agree to participate,” you provide your electronic consent."
  },
  "instructions": {
    "title": "Study Instructions",
    "intro": "You will watch 15 short videos across three blocks.",
    "stepsHeading": "For each video:",
    "steps": [
      "Read the situation description.",
      "Imagine that the spoken request is your own request.",
      "Watch the entire video and observe the robot's movements.",
      "Replay the video if needed, or select Continue to questions to answer all seven questions on one page."
    ],
    "ranking": "At the end of each block, rank the five robot movements.",
    "importantHeading": "Important",
    "important": [
      "There are no right or wrong answers.",
      "Keep the study window active during each trial.",
      "Switching away will trigger a warning. A second occurrence may end the study.",
      "You may take a break between trials or stop the study at any time."
    ],
    "audio": "Please complete the audio check before beginning."
  },
  "blocks": [
    {
      "title": "Block 1",
      "body": [
        "You will watch five videos.",
        "Imagine that the spoken request is your own request.",
        "After each video, answer the questions based on your own interpretation."
      ]
    },
    {
      "title": "Block 2",
      "body": [
        "You will watch five videos.",
        "Each video begins with a spoken request.",
        "Answer the questions based on your own interpretation."
      ]
    },
    {
      "title": "Block 3",
      "body": [
        "You will watch five videos in a different situation.",
        "Base your answers on what you observe in the current situation."
      ]
    }
  ],
  "practice": {
    "videoTitle": "Practice: Identifying the movement to evaluate",
    "videoHint": "Familiarize yourself with the on-screen 'Movement to evaluate' label.",
    "intro": [
      "Before you begin the next block, you will watch a short practice video.",
      "In the following videos, the robot will perform two movements.",
      "The first movement provides context for the interaction. You will be asked to evaluate only the second movement.",
      "The label 'Movement to evaluate' will appear on the screen to help you identify the movement you should evaluate.",
      "This label is part of the study interface and is not a signal produced by the robot.",
      "Please watch the practice video to become familiar with this label."
    ],
    "complete": [
      "You have completed the practice trial.",
      "In the following videos, please evaluate only the movement marked 'Movement to evaluate.'"
    ],
    "summary": "You will also see one separate practice video before the first block with two robot movements."
  },
  "rankingReview": {
    "names": "Use the movement names to recall the movements you evaluated. You may replay any video if you need a reminder before ranking.",
    "cue": "When reviewing a video, focus only on the movement marked 'Movement to evaluate.'"
  },
  "cueInstructions": {
    "second": ["You will see two robot movements in each video.", "Please evaluate only the second movement, which is marked with the label \"{label}.\"", "The first movement provides context for the interaction and is not the movement you are being asked to evaluate."],
    "explanation": "The study interface adds this label to identify the movement you should evaluate."
  },
  "attention": {
    "title": "Attention Reminder",
    "body": [
      "The study window has lost focus.",
      "Please keep the study page active during each trial.",
      "**A second occurrence may end the study.**"
    ]
  },
  "attentionEnd": {
    "title": "Study Terminated",
    "body": [
      "The study has ended because the study window lost focus again after a previous warning.",
      "Please return to Prolific. If you believe this was caused by a technical problem, contact the research team through Prolific Messages."
    ]
  },
  "stop": {
    "title": "Do you want to stop the study?",
    "body": [
      "You may withdraw at any time without giving a reason.",
      "If you stop, you cannot resume this session.",
      "To request deletion of your collected research data, contact the research team through Prolific Messages with your Prolific ID."
    ]
  },
  "completed": {
    "title": "Study Completed",
    "body": [
      "Thank you for participating!",
      "You have completed all three study blocks.",
      "**About this research**",
      "Your responses will help us understand how people interpret household robot movements and improve communication between humans and robots.",
      "**Your research data**",
      "Your data will be managed according to the Participant Information Sheet.",
      "If you have questions or wish to request deletion of your research data, contact the research team through Prolific Messages with your Prolific ID.",
      "Please return to Prolific to complete your submission.",
      "Thank you for your time and contribution."
    ]
  }
};
