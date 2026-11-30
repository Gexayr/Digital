// Browser page translation (e.g. Chrome's Google Translate) replaces text nodes behind React's back,
// and React then crashes with "Failed to execute 'removeChild'/'insertBefore' on 'Node'".
// Tolerate those mismatches instead of blanking the page (widely used workaround, facebook/react#11538).
if (typeof Node === 'function' && Node.prototype) {
  const removeChild = Node.prototype.removeChild;
  Node.prototype.removeChild = function (child) {
    if (child.parentNode !== this) return child;
    return removeChild.call(this, child);
  };
  const insertBefore = Node.prototype.insertBefore;
  Node.prototype.insertBefore = function (node, ref) {
    if (ref && ref.parentNode !== this) return node;
    return insertBefore.call(this, node, ref);
  };
}
