import mongoose from 'mongoose';
const mixed=mongoose.Schema.Types.Mixed;
export const Audit=mongoose.model('Audit',new mongoose.Schema({
 ownerId:{type:String,index:true},ownerName:{type:String,trim:true,maxlength:80},websiteUrl:{type:String,required:true},hostname:{type:String,required:true,index:true},
 purpose:{type:String,enum:['standard','comparison'],default:'standard',index:true},
 status:{type:String,enum:['queued','running','completed','failed'],default:'queued',index:true},
 lenses:{type:[String],default:['seo']},
 startedAt:{type:Date,default:Date.now},completedAt:Date,overallScore:{type:Number,default:null},
 categoryScores:{type:mixed,default:{}},summary:{type:mixed,default:{}},progress:{type:mixed,default:{stage:"queued",percent:0,message:"Waiting for worker"}},error:{type:String,default:null}
},{timestamps:true}));
export const Page=mongoose.model('Page',new mongoose.Schema({
 auditId:{type:mongoose.Schema.Types.ObjectId,index:true,required:true},url:String,statusCode:Number,
 title:String,metaDescription:String,canonical:String,robotsMeta:String,headings:mixed,images:[mixed],
 elementEvidence:[mixed],internalLinks:[mixed],structuredData:[mixed],social:mixed,hreflang:[mixed],pagination:[mixed],securityHeaders:mixed,mixedContent:[mixed],certificate:mixed,contentHash:String,wordCount:Number,fetchStatus:String,errors:[String],headerSnapshot:mixed
},{timestamps:true}));
export const Issue=mongoose.model('Issue',new mongoose.Schema({
 auditId:{type:mongoose.Schema.Types.ObjectId,index:true,required:true},category:String,
 status:{type:String,enum:['open','fixed','ignored'],default:'open',index:true},
 severity:{type:String,enum:['critical','high','medium','low']},title:String,description:String,
 affectedUrls:[String],evidence:mixed,recommendation:String,implementationSteps:[String],effort:String,impact:String,scoreImpact:Number,verification:String,codeExample:String
},{timestamps:true}));

export const AccessibilityAudit = mongoose.model('AccessibilityAudit', new mongoose.Schema({
 ownerId: { type: String, index: true },
 ownerName: { type: String, trim: true, maxlength: 80 },
 requestedUrl: { type: String, required: true, index: true },
 finalUrl: String,
 strategy: { type: String, enum: ['mobile', 'desktop'], default: 'mobile' },
 engine: String,
 status: String,
 score: { type: Number, default: null },
 passedChecks: Number,
 failedChecks: Number,
 testedChecks: Number,
 totalChecks: Number,
 coveragePercent: Number,
 userNeedsSummary: { type: mixed, default: null },
 result: { type: mixed, required: true }
}, { timestamps: true }));

// A short-lived, profile-aware result cache. The key is a one-way hash of the
// normalized URL, task and selected profiles; no client IP or name is stored.
export const AccessibilityCache = mongoose.model('AccessibilityCache', new mongoose.Schema({
 key: { type: String, required: true, unique: true, index: true },
 requestedUrl: { type: String, required: true },
 task: { type: String, required: true },
 profiles: { type: [String], default: [] },
 result: { type: mixed, required: true },
 expiresAt: { type: Date, required: true, index: { expires: 0 } },
}, { timestamps: true }));

// Hourly request counters use a hashed IP and expire automatically.
export const AuditRateLimit = mongoose.model('AuditRateLimit', new mongoose.Schema({
 key: { type: String, required: true, unique: true, index: true },
 count: { type: Number, default: 0 },
 expiresAt: { type: Date, required: true, index: { expires: 0 } },
}, { timestamps: true }));

export const PublicReport = mongoose.model('PublicReport', new mongoose.Schema({
 token: { type: String, required: true, unique: true, index: true },
 report: { type: mixed, required: true },
 expiresAt: { type: Date, required: true, index: { expires: 0 } }
}, { timestamps: true }));


// MongoDB-backed durable audit queue. Jobs are claimed atomically by a worker.
export const AuditJob = mongoose.model('AuditJob', new mongoose.Schema({
  auditId: { type: mongoose.Schema.Types.ObjectId, required: true, unique: true, index: true },
  websiteUrl: { type: String, required: true },
  lenses: { type: [String], default: ['seo'] },
  status: { type: String, enum: ['queued', 'processing', 'completed', 'failed'], default: 'queued', index: true },
  attemptsMade: { type: Number, default: 0 },
  maxAttempts: { type: Number, default: 2 },
  availableAt: { type: Date, default: Date.now, index: true },
  lockedUntil: { type: Date, default: null, index: true },
  workerId: { type: String, default: null },
  lastError: { type: String, default: null },
  startedAt: Date,
  completedAt: Date
}, { timestamps: true }));

export const WorkerHeartbeat = mongoose.model('WorkerHeartbeat', new mongoose.Schema({
  workerId: { type: String, required: true, unique: true },
  hostname: String,
  pid: Number,
  status: { type: String, default: 'online' },
  lastSeenAt: { type: Date, default: Date.now },
  currentAuditId: { type: mongoose.Schema.Types.ObjectId, default: null },
  lastError: { type: String, default: null }
}, { timestamps: true }));
