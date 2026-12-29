import {trial} from '../../lib/trial.js'
import {getStore} from '@netlify/blobs'
export default request=>trial(getStore({name:'kankan-trial-v1',consistency:'strong'}),request)
export const config={path:'/api/trial'}
