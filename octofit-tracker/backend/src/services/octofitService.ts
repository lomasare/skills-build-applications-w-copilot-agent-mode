import { Activity, Team, User, Workout } from '../models/index.js';
import mongoose from 'mongoose';

export async function listActivities() {
  return Activity.find().lean();
}

export async function createActivity(_input: unknown) {
  const input = typeof _input === 'object' && _input !== null
    ? _input as Record<string, unknown>
    : {};
  const { userId, teamId, type, minutes } = input;

  if (
    typeof userId !== 'string'
    || typeof teamId !== 'string'
    || typeof type !== 'string'
    || type.trim().length === 0
    || typeof minutes !== 'number'
    || !Number.isFinite(minutes)
    || minutes <= 0
  ) {
    throw Object.assign(new Error('Invalid activity input'), { status: 400 });
  }

  if (!mongoose.Types.ObjectId.isValid(userId) || !mongoose.Types.ObjectId.isValid(teamId)) {
    throw Object.assign(new Error('Invalid activity reference'), { status: 400 });
  }

  const [user, team] = await Promise.all([
    User.findById(userId).lean(),
    Team.findById(teamId).lean(),
  ]);
  if (!user || !team) {
    throw Object.assign(new Error('Activity references a missing user or team'), { status: 404 });
  }

  return Activity.create({
    user: userId,
    team: teamId,
    type: type.trim(),
    minutes,
    points: minutes,
    occurredAt: new Date(),
  });
}

export async function listTeams() {
  return Team.find().lean();
}

export async function createTeam(_input: unknown) {
  const input = typeof _input === 'object' && _input !== null
    ? _input as Record<string, unknown>
    : {};
  const name = input.name;
  const mascot = input.mascot;

  if (typeof name !== 'string' || name.trim().length === 0) {
    throw Object.assign(new Error('Team name is required'), { status: 400 });
  }
  if (typeof mascot !== 'string' || mascot.trim().length === 0) {
    throw Object.assign(new Error('Team mascot is required'), { status: 400 });
  }

  const rawMembers = input.members === undefined ? [] : input.members;
  if (!Array.isArray(rawMembers)) {
    throw Object.assign(new Error('Team members must be an array'), { status: 400 });
  }

  const memberIds = rawMembers.map((member) => {
    if (typeof member !== 'string' || !mongoose.Types.ObjectId.isValid(member)) {
      throw Object.assign(new Error('Team contains an invalid member reference'), { status: 400 });
    }
    return new mongoose.Types.ObjectId(member).toHexString();
  });

  if (memberIds.length > 0) {
    const members = await User.find({ _id: { $in: memberIds } }).select('_id').lean();
    if (members.length !== new Set(memberIds).size) {
      throw Object.assign(new Error('Team references a missing member'), { status: 404 });
    }
  }

  return Team.create({
    name: name.trim(),
    mascot: typeof mascot === 'string' ? mascot.trim() : '',
    members: memberIds,
  });
}

export async function getLeaderboard() {
  const totals = await Activity.aggregate([
    {
      $group: {
        _id: '$team',
        totalPoints: { $sum: '$points' },
      },
    },
  ]);

  if (totals.length === 0) return [];

  const teamIds = totals.map((entry) => entry._id).filter((id) => mongoose.Types.ObjectId.isValid(id));
  const teams = await Team.find({ _id: { $in: teamIds } }).lean();
  const teamNames = new Map(teams.map((team) => [team._id.toString(), team.name]));

  const leaderboard = totals
    .filter((entry) => teamNames.has(entry._id.toString()))
    .map((entry) => ({
      teamName: teamNames.get(entry._id.toString()) as string,
      totalPoints: entry.totalPoints,
    }))
    .sort((a, b) => b.totalPoints - a.totalPoints || a.teamName.localeCompare(b.teamName));

  return leaderboard.map((entry, index) => ({ ...entry, rank: index + 1 }));
}

export async function suggestWorkouts(userEmail: string) {
  if (typeof userEmail !== 'string' || userEmail.trim().length === 0) {
    throw Object.assign(new Error('User email is required'), { status: 400 });
  }

  const normalizedEmail = userEmail.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail }).collation({ locale: 'en', strength: 2 }).lean();
  if (!user) {
    throw Object.assign(new Error('User not found'), { status: 404 });
  }

  const recentActivities = await Activity.find({ user: user._id })
    .sort({ occurredAt: -1 })
    .limit(10)
    .lean();
  const workouts = await Workout.find().lean();

  const goal = typeof user.fitnessGoal === 'string' ? user.fitnessGoal.toLowerCase() : '';
  const recentTypes = recentActivities
    .map((activity) => activity.type.toLowerCase())
    .filter(Boolean);

  const focusFromType = (value: string) => {
    if (/run|jog|cycle|cycl|cardio|endurance|aerobic|walk/.test(value)) return 'endurance';
    if (/strength|weight|lift|resistance|muscle/.test(value)) return 'strength';
    return value;
  };

  const recentFocuses = recentTypes.map(focusFromType).filter(Boolean);
  const goalFocus = focusFromType(goal);

  const scored = workouts.map((workout) => {
    const focus = workout.focus.toLowerCase();
    let score = 0;
    if (recentFocuses.includes(focus)) score += 10;
    if (goalFocus === focus) score += 6;
    if (recentTypes.includes(focus)) score += 4;
    return { workout, score };
  });

  scored.sort((a, b) => b.score - a.score
    || (a.workout.title ?? '').localeCompare(b.workout.title ?? ''));

  return scored.map(({ workout, score }, index) => {
    const focus = workout.focus.toLowerCase();
    let reason: string;
    if (index === 0 && score > 0) {
      if (recentFocuses.includes(focus)) {
        reason = `Recommended from your recent ${recentTypes[0]} activity and ${focus} focus.`;
      } else if (goalFocus === focus) {
        reason = `Matches your ${goal} fitness goal.`;
      } else {
        reason = `Supports your recent activity pattern and ${focus} focus.`;
      }
    } else {
      reason = `A ${focus} workout for your fitness goals.`;
    }
    return { ...workout, reason };
  });
}

export { User };
