import mediapipe as mp
from mediapipe.tasks import python as mp_python
from mediapipe.tasks.python import vision as mp_vision
print("Tasks API OK")
print("version:", mp.__version__)
print("HandLandmarker:", mp_vision.HandLandmarker)
print("RunningMode:", mp_vision.RunningMode)
