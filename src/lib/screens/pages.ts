/** Every page worth finding by name: address, title, and what someone would look for. */
export const PAGES: readonly (readonly [string, string, string])[] = [
	['today', 'Today', 'Start, calendar, numbers'], ['plan', 'Plan', 'Your week'], ['plan/routines', 'My routines', 'Plan'], ['plan/new', 'New routine', 'Plan'], ['plan/browse', 'Find routines', 'Plan'], ['plan/exercises', 'Exercises', 'Library, how to'],
	['plan/schedule', 'Schedule', 'Which day has what'], ['plan/analysis', 'Routine check', 'Volume, balance'], ['plan/block', 'Training block', 'Weeks, deload'], ['progress', 'Progress', 'Overview'], ['progress/history', 'History', 'Old workouts'],
	['progress/lifts', 'Lifts', 'Records, strength'], ['progress/muscles', 'Muscles', 'Sets a week'], ['progress/body', 'Body', 'Weight, body fat'], ['progress/recovery', 'Recovery', 'Readiness, sleep'], ['progress/habits', 'Habits', 'Streak'], ['progress/metrics', 'Metrics', 'Your own numbers'],
	['progress/charts', 'All charts', 'Progress'], ['you', 'You', 'Profile'], ['you/goals', 'Goals', 'What you train for'], ['you/settings', 'Settings', 'Units, sounds, vibration'], ['you/notifications', 'Notifications', 'Reminders'], ['you/coach', 'Coach', 'How it plans'],
	['you/gyms', 'Gyms', 'Plates, dumbbells, machines'], ['you/phone', 'Phone', 'Health Connect, scale'], ['you/sharing', 'Sharing', 'Public profile'], ['you/api', 'API', 'Keys, webhooks'], ['you/data', 'Your data', 'Import, export, backup'], ['you/account', 'Account', 'Password, sign out'], ['you/about', 'About', 'Version']
];
