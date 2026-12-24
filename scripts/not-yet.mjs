const [name, issue] = process.argv.slice(2)
console.error(`"npm run ${name}" gibt es noch nicht, das kommt mit Issue #${issue}.`)
process.exit(1)
