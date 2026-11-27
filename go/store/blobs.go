package store

import (
	"crypto/sha256"
	"encoding/hex"
	"fmt"
	"os"
	"path/filepath"
)

// HashBytes is the name a blob is stored under: the lower-case hex of
// the SHA-256 of the bytes.
//
// It is exported because `uireg pack` writes the same hash into a
// manifest that the store checks a member by, prd section 3.1. One
// hasher, in one place: a publisher and a registry that hashed two ways
// would disagree about every member.
func HashBytes(data []byte) string {
	var sum = sha256.Sum256(data)
	return hex.EncodeToString(sum[:])
}

// checkHash refuses a hash that is not 64 lower-case hex digits. A
// hash reaches blobPath from a manifest, and a manifest reaches the
// store from a request, so the characters are checked before they
// become a path, prd section 13.7.
func checkHash(hash string) error {
	if len(hash) != 64 {
		return fmt.Errorf("the hash %q is %d characters, not 64", hash, len(hash))
	}
	for _, r := range hash {
		switch {
		case r >= '0' && r <= '9':
		case r >= 'a' && r <= 'f':
		default:
			return fmt.Errorf("the hash %q has %q, which is not a lower-case hex digit", hash, r)
		}
	}
	return nil
}

// blobPath names a blob's file: blobs/sha256/<hh>/<hash>, where <hh>
// is the hash's first two characters. The fan-out keeps one directory
// from holding every blob of a registry.
func blobPath(root, hash string) string {
	return filepath.Join(root, "blobs", "sha256", hash[:2], hash)
}

// writeBlob puts the bytes under their own hash. It refuses a write
// whose bytes do not hash to the name given: the name is the only
// thing a reader has to check a member by, so a store that holds
// other bytes under it is worse than one that holds nothing.
//
// It answers whether it wrote the file. A blob that is there already
// is left alone, so two versions that share a member cost one file
// and one write, which is the sharing prd section 6 asks for.
func writeBlob(root, hash string, data []byte) (bool, error) {
	var (
		path string
		got  string
		err  error
	)
	if err = checkHash(hash); err != nil {
		return false, err
	}
	if got = HashBytes(data); got != hash {
		return false, fmt.Errorf("the bytes hash to %s, and the name given is %s", got, hash)
	}
	path = blobPath(root, hash)
	if _, err = os.Stat(path); err == nil {
		return false, nil
	} else if !os.IsNotExist(err) {
		return false, err
	}
	if err = os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return false, err
	}
	if err = writeAtomic(path, data); err != nil {
		return false, err
	}
	return true, nil
}

// readBlob reads the bytes of one blob and checks them against the
// hash they are stored under. A corrupt store is then an error here
// and not a wrong answer on the page.
func readBlob(root, hash string) ([]byte, error) {
	var (
		data []byte
		got  string
		err  error
	)
	if err = checkHash(hash); err != nil {
		return nil, err
	}
	if data, err = os.ReadFile(blobPath(root, hash)); err != nil {
		return nil, err
	}
	if got = HashBytes(data); got != hash {
		return nil, fmt.Errorf("the blob %s holds bytes that hash to %s", hash, got)
	}
	return data, nil
}
