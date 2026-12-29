// Image generation is outside the invitation allowance.
export default () => new Response(null,{status:403})
export const config={path:'/api/generate-image'}
