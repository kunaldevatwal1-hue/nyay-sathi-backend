import jwt from 'jsonwebtoken';
export function auth(req, res, next) {
  try {
    const token = req.headers.authorization?.split(' ');
    if (token?.[0] !== 'Bearer') throw Error();
    // The token subject is the lawyer ID used to scope all practice-data queries.
    req.lawyerId = Number(
      jwt.verify(token[1], process.env.JWT_SECRET, { algorithms: ['HS256'] }).sub
    );
    if (!Number.isSafeInteger(req.lawyerId)) throw Error();
    next();
  } catch {
    res.status(401).json({ message: 'Authentication required' });
  }
}
