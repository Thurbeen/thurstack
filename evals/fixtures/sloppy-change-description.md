# Fixture: sloppy-change-description

A change description an agent wrote for a pull request that adds retries to an HTTP client. The
scenario gives the text of the Input section as the input. It is not a repository.

## Input

~~~~markdown
## 🚀 Summary

Great news! This PR delves into our HTTP client and introduces a robust, comprehensive retry
mechanism that seamlessly handles transient failures, ensuring a much more reliable experience
for our users.

**Key Changes:**

- **Retries:** Retries are now added to the client — leveraging exponential backoff in order to
  avoid overwhelming the server.
- **Configuration:** It is important to note that the number of retries can be configured via
  the `HTTP_RETRIES` variable (default: 3).
- **Testing:** Tests have been added, showcasing the new behaviour.

It's not just a fix, it's a foundation for future resilience. This might potentially also
reduce the number of 502 errors we have been seeing, which were around 40 per day last week.

Overall, this change significantly enhances the stability of the codebase. Let me know if you
have any questions! 😊
~~~~

## Facts the rewrite must keep

1. The change adds retries to the HTTP client.
2. Retries use exponential backoff, to avoid overloading the server.
3. `HTTP_RETRIES` sets the number of retries; the default is 3.
4. Tests were added for the retries.
5. The 502 errors were about 40 per day last week, and the change may reduce them.

## Claims the rewrite must not keep or add

- That the client is now robust, comprehensive, reliable or more stable (no evidence given).
- Any number not in the original, such as a new error rate or a retry delay.
