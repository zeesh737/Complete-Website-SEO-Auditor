import mongoose from 'mongoose'; import {cfg} from './config.js';
export async function connectDB(){await mongoose.connect(cfg.mongo,{serverSelectionTimeoutMS:10000});console.log('MongoDB connected')}
