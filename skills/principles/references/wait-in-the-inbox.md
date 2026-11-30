# wait-in-the-inbox

**Rule.** Never poll, loop or sleep while waiting for a person, a child Task or a check. Declare
what is needed, then end the turn and wait in the inbox; the answer arrives as a message.

**Why.** A waiting loop burns budget, holds a session open and hides the wait from the
orchestrator, which already knows how to wake the worker.

**Check.** No `sleep`, retry loop or repeated status query in the work; every wait is a declared
question, subscription or result.
